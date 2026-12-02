'use server';

import { redirect } from 'next/navigation';
import { formAction, refreshApp } from '@/lib/action';
import { requireUser } from '@/lib/auth/current-user';
import { formToObject } from '@/lib/validation';
import {
  departmentAssignSchema,
  departmentCreateSchema,
  departmentHeadSchema,
  departmentMoveSchema,
  departmentUpdateSchema,
} from './schemas';
import { assignEmployeeToDepartment, createDepartment, moveDepartment, setDepartmentHead, updateDepartment } from './service';

export const createDepartmentAction = formAction(async (fd) => {
  const actor = await requireUser();
  const dept = await createDepartment(actor, departmentCreateSchema.parse(formToObject(fd)));
  refreshApp();
  redirect(`/departments/${dept.id}`);
});

export const updateDepartmentAction = formAction(async (fd) => {
  const actor = await requireUser();
  const { id, name, description } = departmentUpdateSchema.parse(formToObject(fd));
  await updateDepartment(actor, id, { name, description });
  refreshApp();
  return 'Department updated';
});

export const setHeadAction = formAction(async (fd) => {
  const actor = await requireUser();
  const { id, headId } = departmentHeadSchema.parse(formToObject(fd));
  await setDepartmentHead(actor, id, headId);
  refreshApp();
  return 'Department head updated';
});

export const moveDepartmentAction = formAction(async (fd) => {
  const actor = await requireUser();
  const { id, parentId } = departmentMoveSchema.parse(formToObject(fd));
  await moveDepartment(actor, id, parentId);
  refreshApp();
  return 'Department moved';
});

export const assignEmployeeAction = formAction(async (fd) => {
  const actor = await requireUser();
  const { id, employeeId } = departmentAssignSchema.parse(formToObject(fd));
  await assignEmployeeToDepartment(actor, id, employeeId);
  refreshApp();
  return 'Employee assigned';
});
