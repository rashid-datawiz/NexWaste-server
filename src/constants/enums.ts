export const USER_ROLES = ['CUSTOMER', 'OPERATOR', 'ADMIN'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const REQUEST_STATUSES = [
  'REQUESTED',
  'APPROVED',
  'REJECTED',
  'SCHEDULED',
  'COLLECTED',
  'AWAITING_PAYMENT',
  'PAID',
  'COMPLETED',
  'CANCELLED',
] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const PAYMENT_STATUSES = ['UNPAID', 'PENDING', 'PAID', 'FAILED'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_RECORD_STATUSES = ['PENDING', 'PAID', 'FAILED'] as const;
export type PaymentRecordStatus = (typeof PAYMENT_RECORD_STATUSES)[number];

export const PROCESSING_STATUSES = ['PENDING', 'PROCESSED'] as const;
export type ProcessingStatus = (typeof PROCESSING_STATUSES)[number];

export const NOTIFICATION_TYPES = ['REQUEST', 'PAYMENT', 'RECYCLING'] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const ROLE_REDIRECTS: Record<UserRole, string> = {
  CUSTOMER: '/dashboard',
  OPERATOR: '/operator/dashboard',
  ADMIN: '/admin/dashboard',
};

export const CANCELLABLE_REQUEST_STATUSES: readonly RequestStatus[] = [
  'REQUESTED',
  'APPROVED',
  'SCHEDULED',
];

export const PRE_COLLECTION_STATUSES: readonly RequestStatus[] = [
  'REQUESTED',
  'APPROVED',
  'SCHEDULED',
];

export function isUserRole(value: unknown): value is UserRole {
  return typeof value === 'string' && (USER_ROLES as readonly string[]).includes(value);
}
