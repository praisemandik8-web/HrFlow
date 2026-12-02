import { z } from 'zod';
import { LeaveStatus, LeaveType } from '@prisma/client';
import { blank, dateKey, objectId } from '@/lib/validation';

export const leaveCreateSchema = z
  .object({
    type: z.nativeEnum(LeaveType),
    startDate: dateKey,
    endDate: dateKey,
    reason: z.string().trim().min(5, 'Give a short reason (at least 5 characters)').max(1000),
  })
  .refine((v) => v.endDate >= v.startDate, { path: ['endDate'], message: 'End date cannot be before the start date' });

export const leaveReviewSchema = z.object({
  id: objectId,
  decision: z.enum(['APPROVED', 'REJECTED']),
  note: blank(z.string().trim().max(500)),
});
export const leaveIdSchema = z.object({ id: objectId });
export const leaveFilterSchema = z.object({ status: blank(z.nativeEnum(LeaveStatus)) });

export type LeaveCreateInput = z.infer<typeof leaveCreateSchema>;
