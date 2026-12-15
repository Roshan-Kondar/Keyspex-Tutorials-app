import { getEnv } from '../../config/env.js';
import { assertValidObjectId } from '../../middleware/authorize.js';
import { AppError } from '../../middleware/errorHandler.js';
import { GuardianLinkModel } from '../../models/GuardianLink.js';
import { InstituteModel } from '../../models/Institute.js';
import { NotificationLogModel } from '../../models/NotificationLog.js';
import { ParentNotificationModel } from '../../models/ParentNotification.js';
import { StudentModel } from '../../models/Student.js';
import { StudentFeeModel } from '../../models/StudentFee.js';
import { formatCurrencyFromPaise } from '../../utils/money.js';
import { InstallmentModel } from '../../models/Installment.js';
import { StudentNotificationModel } from '../../models/StudentNotification.js';
import { recordAuditLog } from '../audit/audit.service.js';
import { resolveNotificationProvider } from './notification.provider.js';

export function buildUpiPaymentLink(params: {
  vpa?: string;
  merchantName: string;
  amountPaise: number;
  currency?: string;
  transactionRef: string;
  note: string;
}): string | undefined {
  const cleanVpa = params.vpa?.trim();
  if (!cleanVpa) {
    return undefined;
  }
  const amountMajor = (params.amountPaise / 100).toFixed(2);
  const query = new URLSearchParams({
    pa: cleanVpa,
    pn: params.merchantName,
    am: amountMajor,
    cu: params.currency ?? 'INR',
    tr: params.transactionRef,
    tn: params.note.slice(0, 80)
  });
  return `upi://pay?${query.toString()}`;
}

export class PaymentReminderJob {
  async sendFeeDueReminder(params: {
    instituteId: string;
    actorUserId: string;
    studentFeeId: string;
    channels: Array<'WHATSAPP' | 'SMS'>;
    recipientTargets: Array<'STUDENT' | 'GUARDIAN'>;
    idempotencyKey?: string;
  }) {
    assertValidObjectId(params.studentFeeId, 'studentFeeId');

    const fee = await StudentFeeModel.findOne({
      _id: params.studentFeeId,
      instituteId: params.instituteId
    }).lean();

    if (!fee) {
      throw new AppError(404, 'STUDENT_FEE_NOT_FOUND', 'Student fee not found');
    }

    const outstandingPaise = Math.max(0, fee.totalAmountPaise - fee.paidAmountPaise);
    if (outstandingPaise <= 0) {
      throw new AppError(409, 'FEE_ALREADY_PAID', 'No remaining balance due for this fee');
    }

    const [student, institute] = await Promise.all([
      StudentModel.findOne({ _id: fee.studentId, instituteId: params.instituteId }).lean(),
      InstituteModel.findById(params.instituteId).lean()
    ]);

    if (!student) {
      throw new AppError(404, 'STUDENT_NOT_FOUND', 'Student not found');
    }

    const env = getEnv();
    const provider = resolveNotificationProvider(env.NOTIFICATION_PROVIDER);
    const merchantVpa = institute?.settings?.upiMerchantVpa || env.UPI_MERCHANT_VPA;
    const merchantName = institute?.settings?.upiMerchantName || institute?.name || env.UPI_MERCHANT_NAME;

    const upiLink = buildUpiPaymentLink({
      vpa: merchantVpa,
      merchantName,
      amountPaise: outstandingPaise,
      currency: fee.currency,
      transactionRef: `KSPX-${fee._id.toString().slice(-8).toUpperCase()}`,
      note: `${student.studentCode} ${fee.title}`
    });

    const dateBucket = new Date().toISOString().slice(0, 10);
    const logs = [];

    for (const target of params.recipientTargets) {
      const recipientName = target === 'STUDENT' ? student.fullName : student.guardianName;
      const recipientContact = target === 'STUDENT' ? student.phone : student.guardianPhone;

      for (const channel of params.channels) {
        const keyBase = params.idempotencyKey?.trim() || `${fee._id.toString()}-${dateBucket}`;
        const idempotencyKey = `${keyBase}:${target}:${channel}`;

        const existing = await NotificationLogModel.findOne({
          instituteId: params.instituteId,
          idempotencyKey
        }).lean();

        if (existing) {
          logs.push({
            id: existing._id.toString(),
            recipientType: existing.recipientType,
            recipientName: existing.recipientName,
            channel: existing.channel,
            status: existing.status,
            provider: existing.provider,
            upiLink: existing.upiLink,
            deduplicated: true
          });
          continue;
        }

        if (student.notificationOptOut) {
          const optOutLog = await NotificationLogModel.create({
            instituteId: params.instituteId,
            branchId: fee.branchId,
            studentId: student._id,
            studentFeeId: fee._id,
            recipientType: target,
            recipientName,
            recipientContact,
            channel,
            provider: provider.name,
            templateKey: 'FEE_DUE_REMINDER',
            templateVersion: 'v1',
            upiLink,
            status: 'OPTED_OUT',
            idempotencyKey,
            attempts: 1
          });
          logs.push({
            id: optOutLog._id.toString(),
            recipientType: optOutLog.recipientType,
            recipientName: optOutLog.recipientName,
            channel: optOutLog.channel,
            status: optOutLog.status,
            provider: optOutLog.provider,
            upiLink: optOutLog.upiLink,
            deduplicated: false
          });
          continue;
        }

        const delivery = await provider.send({
          recipientName,
          recipientContact,
          channel,
          templateKey: 'FEE_DUE_REMINDER',
          templateVersion: 'v1',
          variables: {
            studentName: student.fullName,
            feeTitle: fee.title,
            amountDue: formatCurrencyFromPaise(outstandingPaise, fee.currency)
          },
          upiLink
        });

        const createdLog = await NotificationLogModel.create({
          instituteId: params.instituteId,
          branchId: fee.branchId,
          studentId: student._id,
          studentFeeId: fee._id,
          recipientType: target,
          recipientName,
          recipientContact,
          channel,
          provider: delivery.provider,
          templateKey: 'FEE_DUE_REMINDER',
          templateVersion: 'v1',
          upiLink,
          status: delivery.status,
          providerReference: delivery.providerReference,
          idempotencyKey,
          attempts: 1,
          errorMessage: delivery.errorMessage,
          sentAt: delivery.status === 'SENT' ? new Date() : undefined
        });

        logs.push({
          id: createdLog._id.toString(),
          recipientType: createdLog.recipientType,
          recipientName: createdLog.recipientName,
          channel: createdLog.channel,
          status: createdLog.status,
          provider: createdLog.provider,
          upiLink: createdLog.upiLink,
          deduplicated: false
        });
      }
    }
    
    if (
      (params.recipientTargets.includes('STUDENT') ||
        params.recipientTargets.includes('GUARDIAN')) &&
      !student.notificationOptOut
    ) {
      const now = new Date();
      const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
      const hasOverdueInstallment =
        fee.paymentMode === 'INSTALLMENT'
          ? Boolean(
              await InstallmentModel.exists({
                studentFeeId: fee._id,
                status: { $in: ['PENDING', 'PARTIAL'] },
                dueDate: { $lt: now }
              })
            )
          : Boolean(fee.dueDate && fee.dueDate.getTime() < now.getTime());

      const formattedDue = formatCurrencyFromPaise(outstandingPaise, fee.currency);
      const alertType = hasOverdueInstallment ? ('FEE_OVERDUE' as const) : ('FEE_DUE' as const);
      const alertTitle = hasOverdueInstallment
        ? `Overdue Fee: ${fee.title}`
        : `Fee Due: ${fee.title}`;

      if (params.recipientTargets.includes('STUDENT')) {
        const existingStudentAlertToday = await StudentNotificationModel.exists({
          instituteId: params.instituteId,
          studentId: student._id,
          referenceType: 'STUDENT_FEE',
          referenceId: fee._id.toString(),
          createdAt: { $gte: dayStart }
        });

        if (!existingStudentAlertToday) {
          await StudentNotificationModel.create({
            instituteId: params.instituteId,
            branchId: fee.branchId,
            studentId: student._id,
            type: alertType,
            title: alertTitle,
            body: `Balance of ${formattedDue} is pending for ${fee.title}.${upiLink ? ' Tap to pay via UPI.' : ''}`,
            referenceType: 'STUDENT_FEE',
            referenceId: fee._id.toString(),
            upiLink
          });
        }
      }

      if (params.recipientTargets.includes('GUARDIAN')) {
        const activeLinks = await GuardianLinkModel.find({
          instituteId: params.instituteId,
          studentId: student._id,
          status: 'ACTIVE'
        })
          .select('parentUserId')
          .lean();

        for (const link of activeLinks) {
          const existingParentAlertToday = await ParentNotificationModel.exists({
            instituteId: params.instituteId,
            parentUserId: link.parentUserId,
            studentId: student._id,
            referenceType: 'STUDENT_FEE',
            referenceId: fee._id.toString(),
            createdAt: { $gte: dayStart }
          });

          if (!existingParentAlertToday) {
            await ParentNotificationModel.create({
              instituteId: params.instituteId,
              branchId: fee.branchId,
              parentUserId: link.parentUserId,
              studentId: student._id,
              type: alertType,
              title: `${student.fullName}: ${alertTitle}`,
              body: `Balance of ${formattedDue} is pending for ${fee.title}.${upiLink ? ' Tap to pay via UPI.' : ''}`,
              referenceType: 'STUDENT_FEE',
              referenceId: fee._id.toString(),
              upiLink
            });
          }
        }
      }
    }
    
    await recordAuditLog({
      instituteId: params.instituteId,
      branchId: fee.branchId.toString(),
      actorUserId: params.actorUserId,
      actorRole: 'OWNER',
      action: 'PAYMENT_REMINDER_TRIGGERED',
      targetType: 'StudentFee',
      targetId: fee._id.toString(),
      metadata: {
        logCount: logs.length,
        hasUpiInitiationLink: Boolean(upiLink)
      }
    });

    return {
      studentFeeId: fee._id.toString(),
      outstandingPaise,
      upiLink,
      // Explicitly marks UPI deep link as payment initiation only, never confirmation (Context.md §5.9)
      isPaymentConfirmed: false,
      note: 'UPI link is a payment initiation URL only. Record payment only after verified reconciliation.',
      deliveries: logs
    };
  }
}

export const paymentReminderJob = new PaymentReminderJob();

export async function listNotificationLogs(params: {
  instituteId: string;
  studentId?: string;
  limit?: number;
}) {
  const filter: Record<string, unknown> = { instituteId: params.instituteId };
  if (params.studentId) {
    assertValidObjectId(params.studentId, 'studentId');
    filter.studentId = params.studentId;
  }

  const logs = await NotificationLogModel.find(filter)
    .sort({ createdAt: -1 })
    .limit(Math.min(100, params.limit ?? 30))
    .lean();

  return logs.map((l) => ({
    id: l._id.toString(),
    studentId: l.studentId.toString(),
    studentFeeId: l.studentFeeId ? l.studentFeeId.toString() : null,
    recipientType: l.recipientType,
    recipientName: l.recipientName,
    channel: l.channel,
    provider: l.provider,
    templateKey: l.templateKey,
    status: l.status,
    upiLink: l.upiLink,
    createdAt: l.createdAt.toISOString()
  }));
}
