import bcrypt from 'bcryptjs';
import type { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import type { SessionUser } from '@/lib/auth/current-user';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '@/lib/errors';
import { assertCan, can } from '@/lib/permissions';
import { audit } from '@/modules/audit/service';
import type { EmployeeCreateInput, EmployeeFilters, EmployeeUpdateInput } from './schemas';

const PAGE_SIZE = 15;

export const employeeSelect = {
  id: true,
  fullName: true,
  email: true,
  phone: true,
  position: true,
  role: true,
  status: true,
  dateJoined: true,
  profileImage: true,
  departmentId: true,
  department: { select: { id: true, name: true } },
} satisfies Prisma.EmployeeSelect;

export async function listEmployees(actor: SessionUser, f: EmployeeFilters) {
  assertCan(actor, 'employee:read');
  const where: Prisma.EmployeeWhereInput = {
    ...(f.status ? { status: f.status } : {}),
    ...(f.department ? { departmentId: f.department } : {}),
    ...(f.q
      ? {
          OR: [
            { fullName: { contains: f.q, mode: 'insensitive' } },
            { email: { contains: f.q, mode: 'insensitive' } },
            { position: { contains: f.q, mode: 'insensitive' } },
          ],
        }
      : {}),
  };
  const page = f.page ?? 1;
  const [items, total] = await Promise.all([
    db.employee.findMany({ where, select: employeeSelect, orderBy: { fullName: 'asc' }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
    db.employee.count({ where }),
  ]);
  return { items, total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

/** Anyone may read their own profile; reading others requires employee:read. */
export async function getEmployee(actor: SessionUser, id: string) {
  if (id !== actor.id) assertCan(actor, 'employee:read');
  const employee = await db.employee.findUnique({
    where: { id },
    select: { ...employeeSelect, deactivatedAt: true, headOf: { select: { id: true, name: true } } },
  });
  if (!employee) throw new NotFoundError('Employee not found');
  return employee;
}

async function assertDepartmentExists(id?: string) {
  if (id && !(await db.department.findUnique({ where: { id }, select: { id: true } }))) {
    throw new ValidationError('The selected department does not exist');
  }
}

/** Role escalation is Admin-only; HR cannot create or edit Admin accounts. */
function assertRoleChangeAllowed(actor: SessionUser, targetCurrentRole: string, newRole: string) {
  if (newRole !== targetCurrentRole) assertCan(actor, 'employee:assignRole');
  if (targetCurrentRole === 'ADMIN' && actor.role !== 'ADMIN') {
    throw new ForbiddenError('Only an Admin can modify an Admin account');
  }
}

export async function createEmployee(actor: SessionUser, input: EmployeeCreateInput) {
  assertCan(actor, 'employee:manage');
  assertRoleChangeAllowed(actor, 'EMPLOYEE', input.role);
  await assertDepartmentExists(input.departmentId);
  if (await db.employee.findUnique({ where: { email: input.email }, select: { id: true } })) {
    throw new ConflictError('An employee with this email already exists');
  }
  const employee = await db.employee.create({
    data: {
      fullName: input.fullName,
      email: input.email,
      phone: input.phone,
      position: input.position,
      departmentId: input.departmentId,
      role: input.role,
      status: input.status,
      dateJoined: input.dateJoined,
      profileImage: input.profileImage,
      passwordHash: await bcrypt.hash(input.password, 12),
    },
    select: { id: true },
  });
  await audit(actor.id, 'employee.created', 'Employee', employee.id, { email: input.email, role: input.role });
  return employee;
}

export async function updateEmployee(actor: SessionUser, input: EmployeeUpdateInput) {
  assertCan(actor, 'employee:manage');
  const current = await db.employee.findUnique({ where: { id: input.id } });
  if (!current) throw new NotFoundError('Employee not found');
  assertRoleChangeAllowed(actor, current.role, input.role);
  await assertDepartmentExists(input.departmentId);
  if (input.email !== current.email) {
    if (await db.employee.findUnique({ where: { email: input.email }, select: { id: true } })) {
      throw new ConflictError('An employee with this email already exists');
    }
  }
  const newDepartment = input.departmentId ?? null;
  const departmentChanged = newDepartment !== current.departmentId;

  await db.$transaction(async (tx) => {
    await tx.employee.update({
      where: { id: input.id },
      data: {
        fullName: input.fullName,
        email: input.email,
        phone: input.phone ?? null,
        position: input.position,
        departmentId: newDepartment,
        role: input.role,
        profileImage: input.profileImage ?? null,
        dateJoined: input.dateJoined ?? current.dateJoined,
        // Deactivation is its own operation; editing never silently reactivates.
        status: current.status === 'INACTIVE' ? 'INACTIVE' : input.status,
      },
    });
    // Moving away from a department they head vacates that headship.
    if (departmentChanged) {
      await tx.department.updateMany({
        where: { headId: input.id, ...(newDepartment ? { id: { not: newDepartment } } : {}) },
        data: { headId: null },
      });
    }
  });
  await audit(actor.id, 'employee.updated', 'Employee', input.id);
}

/** Soft-delete: history (attendance, leave, messages, audit) stays intact and attributable. */
export async function deactivateEmployee(actor: SessionUser, id: string) {
  assertCan(actor, 'employee:manage');
  if (id === actor.id) throw new ValidationError('You cannot deactivate your own account');
  const target = await db.employee.findUnique({ where: { id }, select: { role: true, status: true } });
  if (!target) throw new NotFoundError('Employee not found');
  if (target.role === 'ADMIN' && actor.role !== 'ADMIN') throw new ForbiddenError('Only an Admin can deactivate an Admin');
  if (target.status === 'INACTIVE') throw new ConflictError('This employee is already deactivated');

  await db.$transaction([
    db.employee.update({ where: { id }, data: { status: 'INACTIVE', deactivatedAt: new Date() } }),
    // A department head must be an active employee.
    db.department.updateMany({ where: { headId: id }, data: { headId: null } }),
  ]);
  await audit(actor.id, 'employee.deactivated', 'Employee', id);
}

export async function reactivateEmployee(actor: SessionUser, id: string) {
  assertCan(actor, 'employee:manage');
  const target = await db.employee.findUnique({ where: { id }, select: { status: true } });
  if (!target) throw new NotFoundError('Employee not found');
  if (target.status !== 'INACTIVE') throw new ConflictError('This employee is already active');
  await db.employee.update({ where: { id }, data: { status: 'ACTIVE', deactivatedAt: null } });
  await audit(actor.id, 'employee.reactivated', 'Employee', id);
}

export const canManageEmployees = (actor: SessionUser) => can(actor, 'employee:manage');
