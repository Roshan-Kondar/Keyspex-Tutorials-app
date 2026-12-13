export const ROLES = ['SUPER_ADMIN', 'OWNER', 'TEACHER', 'STUDENT', 'PARENT'] as const;
export type Role = (typeof ROLES)[number];

export const ACCOUNT_STATUSES = ['ACTIVE', 'INACTIVE', 'SUSPENDED'] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export const BRANCH_STATUSES = ['ACTIVE', 'ARCHIVED'] as const;
export type BranchStatus = (typeof BRANCH_STATUSES)[number];

export const ENROLLMENT_STATUSES = ['ACTIVE', 'INACTIVE', 'COMPLETED', 'DROPPED'] as const;
export type EnrollmentStatus = (typeof ENROLLMENT_STATUSES)[number];

export const FEE_MODES = ['FULL', 'INSTALLMENT'] as const;
export type FeeMode = (typeof FEE_MODES)[number];

export const FEE_SOURCE_TYPES = ['STANDARD_PLAN', 'CUSTOM'] as const;
export type FeeSourceType = (typeof FEE_SOURCE_TYPES)[number];

export const INSTALLMENT_STATUSES = ['PENDING', 'PARTIAL', 'PAID', 'OVERDUE'] as const;
export type InstallmentStatus = (typeof INSTALLMENT_STATUSES)[number];

export const PAYMENT_ENTRY_TYPES = ['PAYMENT', 'REVERSAL'] as const;
export type PaymentEntryType = (typeof PAYMENT_ENTRY_TYPES)[number];

export const PAYMENT_METHODS = ['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'CARD', 'OTHER'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const DAYS_OF_WEEK = [
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
  'SUNDAY'
] as const;
export type DayOfWeek = (typeof DAYS_OF_WEEK)[number];
