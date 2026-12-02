'use server';

import { redirect } from 'next/navigation';
import { formAction, refreshApp } from '@/lib/action';
import { requireUser } from '@/lib/auth/current-user';
import { formToObject } from '@/lib/validation';
import { startConversationSchema } from './schemas';
import { startConversation } from './service';

export const startConversationAction = formAction(async (fd) => {
  const actor = await requireUser();
  const v = startConversationSchema.parse(formToObject(fd));
  const files = fd.getAll('files').filter((f): f is File => f instanceof File && f.size > 0);
  const to = v.recipientType === 'EMPLOYEE' ? { type: 'EMPLOYEE' as const, id: v.toEmployeeId! } : { type: 'DEPARTMENT' as const, id: v.toDepartmentId! };
  const conv = await startConversation(actor, { to, fromDepartmentId: v.fromDepartmentId, content: v.content, files });
  refreshApp();
  redirect(`/messages/${conv.id}`);
});
