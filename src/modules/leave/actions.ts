'use server';

import { formAction, refreshApp } from '@/lib/action';
import { requireUser } from '@/lib/auth/current-user';
import { formToObject } from '@/lib/validation';
import { leaveCreateSchema, leaveIdSchema, leaveReviewSchema } from './schemas';
import { cancelLeaveRequest, createLeaveRequest, reviewLeaveRequest } from './service';

export const submitLeaveAction = formAction(async (fd) => {
  const actor = await requireUser();
  await createLeaveRequest(actor, leaveCreateSchema.parse(formToObject(fd)));
  refreshApp();
  return 'Leave request submitted';
});

export const reviewLeaveAction = formAction(async (fd) => {
  const actor = await requireUser();
  const { id, decision, note } = leaveReviewSchema.parse(formToObject(fd));
  await reviewLeaveRequest(actor, id, decision, note);
  refreshApp();
  return decision === 'APPROVED' ? 'Request approved' : 'Request rejected';
});

export const cancelLeaveAction = formAction(async (fd) => {
  const actor = await requireUser();
  await cancelLeaveRequest(actor, leaveIdSchema.parse(formToObject(fd)).id);
  refreshApp();
  return 'Request cancelled';
});
