import { cache } from 'react';
import { redirect } from 'next/navigation';
import { db } from '@/lib/db';
import { readSessionEmployeeId } from './session';

/**
 * Loads the authenticated employee fresh from the database, so role changes and
 * deactivation take effect immediately (no stale claims inside the token).
 */
export const getCurrentUser = cache(async () => {
  const id = await readSessionEmployeeId();
  if (!id || !/^[a-f\d]{24}$/i.test(id)) return null;
  const user = await db.employee.findUnique({
    where: { id },
    select: { id: true, fullName: true, email: true, role: true, status: true, departmentId: true, position: true },
  });
  if (!user || user.status === 'INACTIVE') return null;
  return user;
});

export type SessionUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  return user;
}
