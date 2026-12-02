import type { Role } from '@prisma/client';
import { ForbiddenError } from '@/lib/errors';

export type Action =
  | 'employee:read'
  | 'employee:manage'
  | 'employee:assignRole'
  | 'department:manage'
  | 'leave:review'
  | 'attendance:viewAll'
  | 'audit:view'
  | 'dashboard:org';

const HR: readonly Action[] = [
  'employee:read',
  'employee:manage',
  'department:manage',
  'leave:review',
  'attendance:viewAll',
  'audit:view',
  'dashboard:org',
];

/** Single source of truth for role capabilities (RBAC). Department-scoped rules live in modules/messaging/visibility. */
const MATRIX: Record<Role, ReadonlySet<Action>> = {
  ADMIN: new Set<Action>([...HR, 'employee:assignRole']),
  HR_MANAGER: new Set<Action>(HR),
  EMPLOYEE: new Set<Action>(),
};

export const can = (user: { role: Role }, action: Action): boolean => MATRIX[user.role].has(action);

export function assertCan(user: { role: Role }, action: Action): void {
  if (!can(user, action)) throw new ForbiddenError();
}
