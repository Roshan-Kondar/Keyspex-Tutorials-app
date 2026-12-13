import argon2 from 'argon2';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { UserModel } from '../src/models/User.js';
import { provisionOwnerAccount } from '../src/modules/auth/auth.service.js';
import { clearTestDatabase, setupTestDatabase, teardownTestDatabase } from './setup.js';

async function setupSeed() {
  const app = createApp();
  const hash = await argon2.hash('SuperPass!2026', { type: argon2.argon2id });
  const superAdmin = await UserModel.create({
    name: 'Admin',
    email: 'admin@keyspex.test',
    passwordHash: hash,
    role: 'SUPER_ADMIN',
    instituteId: null,
    status: 'ACTIVE'
  });

  const owner = await provisionOwnerAccount({
    actorUserId: superAdmin._id.toString(),
    ownerName: 'Owner',
    ownerEmail: 'owner@keyspex.test',
    password: 'OwnerPass!2026',
    instituteName: 'Keyspex Tutorials',
    initialBranch: { name: 'Main Branch', code: 'MAIN', address: 'Pune' }
  });

  const loginRes = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'owner@keyspex.test', password: 'OwnerPass!2026' });
  const token = loginRes.body.data.accessToken as string;
  const branch1Id = owner.initialBranch!.id;

  const branch2Res = await request(app)
    .post('/api/v1/branches')
    .set('Authorization', `Bearer ${token}`)
    .send({ name: 'East Branch', code: 'EAST', address: 'Viman Nagar' });
  const branch2Id = branch2Res.body.data.id as string;

  const s1 = await request(app)
    .post('/api/v1/students')
    .set('Authorization', `Bearer ${token}`)
    .send({
      branchId: branch1Id,
      fullName: 'Aarav Deshmukh',
      phone: '+919800010001',
      guardianName: 'Sunil Deshmukh',
      guardianPhone: '+919800010002'
    });

  const s2 = await request(app)
    .post('/api/v1/students')
    .set('Authorization', `Bearer ${token}`)
    .send({
      branchId: branch2Id,
      fullName: 'Diya Nair',
      phone: '+919800020001',
      guardianName: 'Meera Nair',
      guardianPhone: '+919800020002'
    });

  return {
    app,
    token,
    branch1Id,
    branch2Id,
    student1Id: s1.body.data.id as string,
    student2Id: s2.body.data.id as string
  };
}

describe('Phase 5 — Fees, Payments, Reversals, Analytics & Notifications', () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  beforeEach(async () => {
    await clearTestDatabase();
  });

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it('enforces integer-paise fees, installment sum check, idempotent payments, overpayment block, and append-only reversals', async () => {
    const { app, token, branch1Id, student1Id } = await setupSeed();

    // Create standard fee plan (₹12,000 = 1,200,000 paise)
    const planRes = await request(app)
      .post('/api/v1/fees/plans')
      .set('Authorization', `Bearer ${token}`)
      .send({
        branchId: branch1Id,
        name: 'JEE Foundation Annual',
        amountPaise: 1200000,
        defaultMode: 'INSTALLMENT'
      });
    expect(planRes.status).toBe(201);
    const planId = planRes.body.data.id as string;

    // Mismatched installment total must fail
    const badFeeRes = await request(app)
      .post(`/api/v1/students/${student1Id}/fees`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        sourceType: 'STANDARD_PLAN',
        feePlanId: planId,
        paymentMode: 'INSTALLMENT',
        installments: [
          { label: 'Term 1', dueDate: '2025-01-01T00:00:00.000Z', amountPaise: 500000 },
          { label: 'Term 2', dueDate: '2027-01-01T00:00:00.000Z', amountPaise: 600000 }
        ]
      });
    expect(badFeeRes.status).toBe(400);
    expect(badFeeRes.body.error.code).toBe('INSTALLMENT_SUM_MISMATCH');

    // Valid installment schedule: 700,000 overdue + 500,000 future
    const feeRes = await request(app)
      .post(`/api/v1/students/${student1Id}/fees`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        sourceType: 'STANDARD_PLAN',
        feePlanId: planId,
        paymentMode: 'INSTALLMENT',
        installments: [
          { label: 'Term 1', dueDate: '2025-01-01T00:00:00.000Z', amountPaise: 700000 },
          { label: 'Term 2', dueDate: '2027-06-01T00:00:00.000Z', amountPaise: 500000 }
        ]
      });
    expect(feeRes.status).toBe(201);
    const feeId = feeRes.body.data.id as string;

    // Record ₹8,000 (800,000 paise) payment — covers Term 1 (700,000) + partial Term 2 (100,000)
    const payRes1 = await request(app)
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', 'pay-idem-1')
      .send({
        studentFeeId: feeId,
        amountPaise: 800000,
        method: 'UPI',
        referenceNumber: 'UTR12345'
      });
    expect(payRes1.status).toBe(201);
    expect(payRes1.body.data.updatedFee.paidAmountPaise).toBe(800000);
    expect(payRes1.body.data.updatedFee.outstandingPaise).toBe(400000);
    const paymentId = payRes1.body.data.id as string;

    // Idempotent retry replays exact same response without double charging
    const payReplay = await request(app)
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', 'pay-idem-1')
      .send({
        studentFeeId: feeId,
        amountPaise: 800000,
        method: 'UPI',
        referenceNumber: 'UTR12345'
      });
    expect(payReplay.status).toBe(201);
    expect(payReplay.body.data.id).toBe(paymentId);

    // Same Idempotency-Key with different amount returns 409 conflict
    const payConflict = await request(app)
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', 'pay-idem-1')
      .send({
        studentFeeId: feeId,
        amountPaise: 100000,
        method: 'CASH'
      });
    expect(payConflict.status).toBe(409);

    // Overpayment beyond remaining ₹4,000 (400,000 paise) fails with 409
    const overpay = await request(app)
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${token}`)
      .send({
        studentFeeId: feeId,
        amountPaise: 450000,
        method: 'CASH'
      });
    expect(overpay.status).toBe(409);
    expect(overpay.body.error.code).toBe('OVERPAYMENT_NOT_ALLOWED');

    // Receipt retrieval works
    const receiptRes = await request(app)
      .get(`/api/v1/payments/${paymentId}/receipt`)
      .set('Authorization', `Bearer ${token}`);
    expect(receiptRes.status).toBe(200);
    expect(receiptRes.body.data.amountPaise).toBe(800000);

    // Append-only reversal restores fee & installment balances
    const revRes = await request(app)
      .post(`/api/v1/payments/${paymentId}/reverse`)
      .set('Authorization', `Bearer ${token}`)
      .send({ reason: 'Cheque bounced / bank reversal' });
    expect(revRes.status).toBe(201);
    expect(revRes.body.data.updatedFee.paidAmountPaise).toBe(0);
    expect(revRes.body.data.updatedFee.outstandingPaise).toBe(1200000);
    expect(revRes.body.data.updatedFee.status).toBe('PENDING');

    // Double reversal is blocked
    const revDup = await request(app)
      .post(`/api/v1/payments/${paymentId}/reverse`)
      .set('Authorization', `Bearer ${token}`)
      .send({ reason: 'Second attempt' });
    expect(revDup.status).toBe(409);
    expect(revDup.body.error.code).toBe('PAYMENT_ALREADY_REVERSED');
  });

  it('reconciles analytics & dashboard across branches and triggers idempotent UPI reminder dry-run without marking fee paid', async () => {
    const { app, token, branch1Id, branch2Id, student1Id, student2Id } = await setupSeed();

    // Student 1 (Branch 1): Custom fee ₹10,000 (1,000,000 paise), due in past, ₹4,000 paid
    const fee1 = await request(app)
      .post(`/api/v1/students/${student1Id}/fees`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        sourceType: 'CUSTOM',
        title: 'Custom Crash Course',
        totalAmountPaise: 1000000,
        paymentMode: 'FULL',
        dueDate: '2025-02-01T00:00:00.000Z'
      });
    const fee1Id = fee1.body.data.id as string;

    await request(app)
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${token}`)
      .send({
        studentFeeId: fee1Id,
        amountPaise: 400000,
        method: 'CASH'
      });

    // Student 2 (Branch 2): Custom fee ₹5,000 (500,000 paise), fully paid
    const fee2 = await request(app)
      .post(`/api/v1/students/${student2Id}/fees`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        sourceType: 'CUSTOM',
        title: 'Test Series',
        totalAmountPaise: 500000,
        paymentMode: 'FULL',
        dueDate: '2027-02-01T00:00:00.000Z'
      });
    const fee2Id = fee2.body.data.id as string;

    await request(app)
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${token}`)
      .send({
        studentFeeId: fee2Id,
        amountPaise: 500000,
        method: 'UPI'
      });

    // Institute-wide analytics must reconcile: expected 15,000, collected 9,000, outstanding 6,000, overdue 6,000
    const analyticsAll = await request(app)
      .get('/api/v1/analytics/overview?branchId=ALL')
      .set('Authorization', `Bearer ${token}`);
    expect(analyticsAll.status).toBe(200);
    expect(analyticsAll.body.data.totals).toEqual({
      expectedPaise: 1500000,
      collectedPaise: 900000,
      outstandingPaise: 600000,
      overduePaise: 600000
    });
    expect(analyticsAll.body.data.paymentStatusDistribution).toEqual({
      paid: 1,
      partial: 0,
      pending: 0,
      overdue: 1
    });

    // Dashboard for Branch 1 must match Branch 1 breakdown exactly
    const dashB1 = await request(app)
      .get(`/api/v1/dashboard/overview?branchId=${branch1Id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(dashB1.status).toBe(200);
    expect(dashB1.body.data.metrics.feesCollectedInPeriodPaise).toBe(400000);
    expect(dashB1.body.data.metrics.outstandingBalancePaise).toBe(600000);
    expect(dashB1.body.data.metrics.overdueBalancePaise).toBe(600000);

    // Branch 2 analytics
    const analyticsB2 = await request(app)
      .get(`/api/v1/analytics/overview?branchId=${branch2Id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(analyticsB2.body.data.totals).toEqual({
      expectedPaise: 500000,
      collectedPaise: 500000,
      outstandingPaise: 0,
      overduePaise: 0
    });

    // Export CSV
    const exportRes = await request(app)
      .get('/api/v1/analytics/collections/export.csv?branchId=ALL')
      .set('Authorization', `Bearer ${token}`);
    expect(exportRes.status).toBe(200);
    expect(exportRes.text).toContain('ReceiptNumber');
    expect(exportRes.text).toContain('4000.00');

    // Payment reminder creates UPI initiation URL and dry-run log; does NOT confirm payment
    const rem1 = await request(app)
      .post('/api/v1/notifications/payment-reminders')
      .set('Authorization', `Bearer ${token}`)
      .send({
        studentFeeId: fee1Id,
        channels: ['WHATSAPP'],
        recipientTargets: ['STUDENT', 'GUARDIAN']
      });
    expect(rem1.status).toBe(200);
    expect(rem1.body.data.isPaymentConfirmed).toBe(false);
    expect(rem1.body.data.upiLink).toContain('upi://pay?');
    expect(rem1.body.data.upiLink).toContain('am=6000.00');
    expect(rem1.body.data.deliveries).toHaveLength(2);
    expect(rem1.body.data.deliveries[0].status).toBe('SKIPPED_DRY_RUN');
    expect(rem1.body.data.deliveries[0].deduplicated).toBe(false);

    // Calling reminder again on same day deduplicates cleanly
    const rem2 = await request(app)
      .post('/api/v1/notifications/payment-reminders')
      .set('Authorization', `Bearer ${token}`)
      .send({
        studentFeeId: fee1Id,
        channels: ['WHATSAPP'],
        recipientTargets: ['STUDENT', 'GUARDIAN']
      });
    expect(rem2.status).toBe(200);
    expect(rem2.body.data.deliveries[0].deduplicated).toBe(true);

    // Fee remains unpaid after reminder
    const feeCheck = await request(app)
      .get(`/api/v1/students/${student1Id}/fees`)
      .set('Authorization', `Bearer ${token}`);
    expect(feeCheck.body.data[0].paidAmountPaise).toBe(400000);
    expect(feeCheck.body.data[0].outstandingPaise).toBe(600000);
  });
});
