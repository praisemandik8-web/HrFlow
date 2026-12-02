'use server';

import { redirect } from 'next/navigation';
import { formAction, refreshApp } from '@/lib/action';
import { requireUser } from '@/lib/auth/current-user';
import { formToObject } from '@/lib/validation';
import { employeeCreateSchema, employeeIdSchema, employeeUpdateSchema } from './schemas';
import { createEmployee, deactivateEmployee, reactivateEmployee, updateEmployee } from './service';

export const createEmployeeAction = formAction(async (fd) => {
  const actor = await requireUser();
  const employee = await createEmployee(actor, employeeCreateSchema.parse(formToObject(fd)));
  refreshApp();
  redirect(`/employees/${employee.id}`);
});

export const updateEmployeeAction = formAction(async (fd) => {
  const actor = await requireUser();
  await updateEmployee(actor, employeeUpdateSchema.parse(formToObject(fd)));
  refreshApp();
  return 'Employee updated';
});

export const deactivateEmployeeAction = formAction(async (fd) => {
  const actor = await requireUser();
  await deactivateEmployee(actor, employeeIdSchema.parse(formToObject(fd)).id);
  refreshApp();
  return 'Employee deactivated';
});

export const reactivateEmployeeAction = formAction(async (fd) => {
  const actor = await requireUser();
  await reactivateEmployee(actor, employeeIdSchema.parse(formToObject(fd)).id);
  refreshApp();
  return 'Employee reactivated';
});
