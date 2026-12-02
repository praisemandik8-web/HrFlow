import type { LeaveStatus } from '@prisma/client';
import { db } from '@/lib/db';
import type { SessionUser } from '@/lib/auth/current-user';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '@/lib/errors';
import { dateKeyToDate, toDateKey } from '@/lib/format';
import { assertCan } from '@/lib/permissions';
import { audit } from '@/modules/audit/service';
import type { LeaveCreateInput } from './schemas';

const MAX_DAYS = 365;

/** Allowed transitions. Terminal states have no outgoing edges. */
const TRANSITIONS: Record<LeaveStatus, readonly LeaveStatus[]> = {
  PENDING: ['APPROVED', 'REJECTED', 'CANCELLED'],
  APPROVED: [],
  REJECTED: [],
  CANCELLED: [],
};

const include = {
  requester: { select: { id: true, fullName: true, department: { select: { name: true } } } },
  reviewer: { select: { fullName: true } },
} as const;

export async function createLeaveRequest(actor: SessionUser, input: LeaveCreateInput) {
  if (input.startDate < toDateKey()) throw new ValidationError('Start date cannot be in the past');
  const start = dateKeyToDate(input.startDate);
  const end = dateKeyToDate(input.endDate);
  if ((end.getTime() - start.getTime()) / 86_400_000 + 1 > MAX_DAYS) {
    throw new ValidationError(`A single request cannot exceed ${MAX_DAYS} days`);
  }
  // Interval overlap with the requester's own pending/approved requests.
  const overlap = await db.leaveRequest.findFirst({
    where: { requesterId: actor.id, status: { in: ['PENDING', 'APPROVED'] }, startDate: { lte: end }, endDate: { gte: start } },
    select: { id: true },
  });
  if (overlap) throw new ConflictError('You already have a pending or approved request overlapping these dates');

  const leave = await db.leaveRequest.create({
    data: { type: input.type, startDate: start, endDate: end, reason: input.reason, requesterId: actor.id },
    select: { id: true },
  });
  await audit(actor.id, 'leave.submitted', 'LeaveRequest', leave.id, { type: input.type, from: input.startDate, to: input.endDate });
  return leave;
}

export async function reviewLeaveRequest(actor: SessionUser, id: string, decision: 'APPROVED' | 'REJECTED', note?: string) {
  assertCan(actor, 'leave:review');
  const leave = await db.leaveRequest.findUnique({ where: { id }, select: { requesterId: true, status: true } });
  if (!leave) throw new NotFoundError('Leave request not found');
  if (leave.requesterId === actor.id) throw new ForbiddenError('You cannot review your own leave request');
  if (!TRANSITIONS[leave.status].includes(decision)) throw new ConflictError(`This request is already ${leave.status.toLowerCase()}`);

  // Compare-and-set so two reviewers cannot both decide the same request.
  const { count } = await db.leaveRequest.updateMany({
    where: { id, status: 'PENDING' },
    data: { status: decision, reviewerId: actor.id, reviewedAt: new Date(), reviewNote: note ?? null },
  });
  if (count === 0) throw new ConflictError('This request was already reviewed by someone else');
  await audit(actor.id, decision === 'APPROVED' ? 'leave.approved' : 'leave.rejected', 'LeaveRequest', id, { note: note ?? null });
}

export async function cancelLeaveRequest(actor: SessionUser, id: string) {
  const leave = await db.leaveRequest.findUnique({ where: { id }, select: { requesterId: true, status: true } });
  if (!leave || leave.requesterId !== actor.id) throw new NotFoundError('Leave request not found');
  if (!TRANSITIONS[leave.status].includes('CANCELLED')) throw new ConflictError('Only pending requests can be cancelled');
  const { count } = await db.leaveRequest.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'CANCELLED' } });
  if (count === 0) throw new ConflictError('This request has already been reviewed');
  await audit(actor.id, 'leave.cancelled', 'LeaveRequest', id);
}

export const listMyLeave = (actor: SessionUser) =>
  db.leaveRequest.findMany({ where: { requesterId: actor.id }, orderBy: { createdAt: 'desc' }, take: 50, include });

export async function listPendingLeave(actor: SessionUser) {
  assertCan(actor, 'leave:review');
  return db.leaveRequest.findMany({ where: { status: 'PENDING' }, orderBy: { createdAt: 'asc' }, take: 100, include });
}

export async function listLeaveHistory(actor: SessionUser, status?: LeaveStatus) {
  assertCan(actor, 'leave:review');
  return db.leaveRequest.findMany({
    where: { status: status ?? { not: 'PENDING' } },
    orderBy: { createdAt: 'desc' },
    take: 50,
    include,
  });
}
