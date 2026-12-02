import { db } from '@/lib/db';
import type { SessionUser } from '@/lib/auth/current-user';
import { NotFoundError, ValidationError } from '@/lib/errors';
import { assertCan } from '@/lib/permissions';
import { audit } from '@/modules/audit/service';
import type { DepartmentCreateInput } from './schemas';

export type DepartmentNode = {
  id: string;
  name: string;
  description: string | null;
  headName: string | null;
  memberCount: number;
  children: DepartmentNode[];
};

/** Whole tree in one query + O(n) assembly. Fine for thousands of departments. */
export async function getDepartmentTree(): Promise<DepartmentNode[]> {
  const rows = await db.department.findMany({
    orderBy: { name: 'asc' },
    select: {
      id: true,
      name: true,
      description: true,
      parentId: true,
      head: { select: { fullName: true } },
      _count: { select: { members: true } },
    },
  });
  const nodes = new Map<string, DepartmentNode>(
    rows.map((r) => [
      r.id,
      { id: r.id, name: r.name, description: r.description, headName: r.head?.fullName ?? null, memberCount: r._count.members, children: [] },
    ]),
  );
  const roots: DepartmentNode[] = [];
  for (const r of rows) {
    const node = nodes.get(r.id)!;
    const parent = r.parentId ? nodes.get(r.parentId) : undefined;
    (parent ? parent.children : roots).push(node);
  }
  return roots;
}

/** Flat list with a readable path ("Human Resources / Recruitment") for <select> options. */
export async function listDepartmentOptions(): Promise<{ id: string; label: string; ancestorIds: string[] }[]> {
  const rows = await db.department.findMany({ select: { id: true, name: true, ancestorIds: true } });
  const names = new Map(rows.map((r) => [r.id, r.name]));
  return rows
    .map((r) => ({
      id: r.id,
      ancestorIds: r.ancestorIds,
      label: [...r.ancestorIds.map((a) => names.get(a) ?? '?'), r.name].join(' / '),
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

export async function getDepartment(id: string) {
  const dept = await db.department.findUnique({
    where: { id },
    include: {
      head: { select: { id: true, fullName: true } },
      children: { orderBy: { name: 'asc' }, select: { id: true, name: true, _count: { select: { members: true } } } },
      members: { orderBy: { fullName: 'asc' }, select: { id: true, fullName: true, position: true, status: true } },
    },
  });
  if (!dept) throw new NotFoundError('Department not found');
  const found = dept.ancestorIds.length
    ? await db.department.findMany({ where: { id: { in: dept.ancestorIds } }, select: { id: true, name: true } })
    : [];
  // Backward relationship: root -> ... -> parent, in hierarchy order.
  const ancestors = dept.ancestorIds.flatMap((aid) => found.filter((f) => f.id === aid));
  return { ...dept, ancestors };
}

export async function getDescendantIds(id: string): Promise<string[]> {
  const rows = await db.department.findMany({ where: { ancestorIds: { has: id } }, select: { id: true } });
  return rows.map((r) => r.id);
}

async function assertValidHead(headId: string) {
  const head = await db.employee.findUnique({ where: { id: headId }, select: { status: true } });
  if (!head) throw new ValidationError('The selected department head does not exist');
  if (head.status === 'INACTIVE') throw new ValidationError('A department head must be an active employee');
}

export async function createDepartment(actor: SessionUser, input: DepartmentCreateInput) {
  assertCan(actor, 'department:manage');
  let ancestorIds: string[] = [];
  if (input.parentId) {
    const parent = await db.department.findUnique({ where: { id: input.parentId }, select: { id: true, ancestorIds: true } });
    if (!parent) throw new ValidationError('The selected parent department does not exist');
    ancestorIds = [...parent.ancestorIds, parent.id];
  }
  if (input.headId) await assertValidHead(input.headId);
  const dept = await db.department.create({
    data: { name: input.name, description: input.description, parentId: input.parentId, headId: input.headId, ancestorIds },
    select: { id: true },
  });
  await audit(actor.id, 'department.created', 'Department', dept.id, { name: input.name });
  return dept;
}

export async function updateDepartment(actor: SessionUser, id: string, data: { name: string; description?: string }) {
  assertCan(actor, 'department:manage');
  if (!(await db.department.findUnique({ where: { id }, select: { id: true } }))) throw new NotFoundError('Department not found');
  await db.department.update({ where: { id }, data: { name: data.name, description: data.description ?? null } });
  await audit(actor.id, 'department.updated', 'Department', id);
}

export async function setDepartmentHead(actor: SessionUser, id: string, headId?: string) {
  assertCan(actor, 'department:manage');
  if (!(await db.department.findUnique({ where: { id }, select: { id: true } }))) throw new NotFoundError('Department not found');
  if (headId) await assertValidHead(headId);
  await db.department.update({ where: { id }, data: { headId: headId ?? null } });
  await audit(actor.id, 'department.head_changed', 'Department', id, { headId: headId ?? null });
}

/**
 * Re-parent a department. Cycle prevention is a single check against the target's
 * materialised ancestor path; descendants' paths are rewritten atomically.
 */
export async function moveDepartment(actor: SessionUser, id: string, newParentId?: string) {
  assertCan(actor, 'department:manage');
  const dept = await db.department.findUnique({ where: { id }, select: { id: true } });
  if (!dept) throw new NotFoundError('Department not found');
  if (newParentId === id) throw new ValidationError('A department cannot be its own parent');

  let chain: string[] = [];
  if (newParentId) {
    const parent = await db.department.findUnique({ where: { id: newParentId }, select: { id: true, ancestorIds: true } });
    if (!parent) throw new ValidationError('The selected parent department does not exist');
    if (parent.ancestorIds.includes(id)) {
      throw new ValidationError('A department cannot be moved beneath one of its own descendants');
    }
    chain = [...parent.ancestorIds, parent.id];
  }

  const descendants = await db.department.findMany({ where: { ancestorIds: { has: id } }, select: { id: true, ancestorIds: true } });
  await db.$transaction([
    db.department.update({ where: { id }, data: { parentId: newParentId ?? null, ancestorIds: chain } }),
    ...descendants.map((d) =>
      db.department.update({
        where: { id: d.id },
        data: { ancestorIds: [...chain, ...d.ancestorIds.slice(d.ancestorIds.indexOf(id))] },
      }),
    ),
  ]);
  await audit(actor.id, 'department.moved', 'Department', id, { newParentId: newParentId ?? null });
}

export async function assignEmployeeToDepartment(actor: SessionUser, departmentId: string, employeeId: string) {
  assertCan(actor, 'department:manage');
  const [dept, emp] = await Promise.all([
    db.department.findUnique({ where: { id: departmentId }, select: { id: true } }),
    db.employee.findUnique({ where: { id: employeeId }, select: { status: true } }),
  ]);
  if (!dept) throw new NotFoundError('Department not found');
  if (!emp) throw new NotFoundError('Employee not found');
  if (emp.status === 'INACTIVE') throw new ValidationError('Deactivated employees cannot be assigned to a department');
  await db.$transaction([
    db.employee.update({ where: { id: employeeId }, data: { departmentId } }),
    db.department.updateMany({ where: { headId: employeeId, id: { not: departmentId } }, data: { headId: null } }),
  ]);
  await audit(actor.id, 'department.employee_assigned', 'Department', departmentId, { employeeId });
}
