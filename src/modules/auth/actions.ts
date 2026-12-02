'use server';

import { redirect } from 'next/navigation';
import { formAction } from '@/lib/action';
import { createSession, destroySession } from '@/lib/auth/session';
import { formToObject } from '@/lib/validation';
import { loginSchema, registerSchema } from './schemas';
import { authenticate, registerEmployee } from './service';

export const loginAction = formAction(async (fd) => {
  const input = loginSchema.parse(formToObject(fd));
  const employee = await authenticate(input);
  await createSession(employee.id);
  redirect('/dashboard');
});

export const registerAction = formAction(async (fd) => {
  const input = registerSchema.parse(formToObject(fd));
  const employee = await registerEmployee(input);
  await createSession(employee.id);
  redirect('/dashboard');
});

export async function logoutAction(): Promise<void> {
  destroySession();
  redirect('/login');
}
