'use server';

import { formAction, refreshApp } from '@/lib/action';
import { requireUser } from '@/lib/auth/current-user';
import { clockIn, clockOut } from './service';

export const clockInAction = formAction(async () => {
  await clockIn(await requireUser());
  refreshApp();
  return 'Clocked in';
});

export const clockOutAction = formAction(async () => {
  await clockOut(await requireUser());
  refreshApp();
  return 'Clocked out';
});
