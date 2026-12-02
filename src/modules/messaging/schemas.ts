import { z } from 'zod';
import { MAX_MESSAGE_LENGTH } from '@/lib/storage/limits';
import { blank, objectId } from '@/lib/validation';

export const messageContentSchema = z.string().trim().max(MAX_MESSAGE_LENGTH, `Messages are limited to ${MAX_MESSAGE_LENGTH} characters`);

export const startConversationSchema = z
  .object({
    recipientType: z.enum(['EMPLOYEE', 'DEPARTMENT']),
    toEmployeeId: blank(objectId),
    toDepartmentId: blank(objectId),
    fromDepartmentId: blank(objectId),
    content: messageContentSchema,
  })
  .refine((v) => (v.recipientType === 'EMPLOYEE' ? !!v.toEmployeeId : !!v.toDepartmentId), {
    path: ['toEmployeeId'],
    message: 'Choose a recipient',
  });

export const sendMessageSchema = z.object({
  content: messageContentSchema,
  senderDepartmentId: blank(objectId),
});
