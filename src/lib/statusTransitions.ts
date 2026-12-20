import { RequestStatus } from '@/types/wasteworth';

export const ALL_REQUEST_STATUSES: RequestStatus[] = [
  'NEW',
  'UNDER_REVIEW',
  'QUOTED',
  'ACCEPTED',
  'IN_PRODUCTION',
  'COMPLETED',
  'REJECTED',
  'CANCELLED',
];

/**
 * Allowed status transitions enforced server-side.
 * Same-status updates are always allowed (e.g., editing notes without changing status).
 */
export const ALLOWED_STATUS_TRANSITIONS: Record<RequestStatus, RequestStatus[]> = {
  NEW: ['UNDER_REVIEW', 'QUOTED', 'ACCEPTED', 'REJECTED', 'CANCELLED'],
  UNDER_REVIEW: ['QUOTED', 'ACCEPTED', 'REJECTED', 'CANCELLED', 'NEW'],
  QUOTED: ['ACCEPTED', 'REJECTED', 'CANCELLED', 'UNDER_REVIEW'],
  ACCEPTED: ['IN_PRODUCTION', 'COMPLETED', 'CANCELLED'],
  IN_PRODUCTION: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  REJECTED: ['UNDER_REVIEW'],
  CANCELLED: ['UNDER_REVIEW'],
};

export function isValidStatusTransition(
  fromStatus: RequestStatus,
  toStatus: RequestStatus
): boolean {
  if (fromStatus === toStatus) return true;
  const allowed = ALLOWED_STATUS_TRANSITIONS[fromStatus] || [];
  return allowed.includes(toStatus);
}
