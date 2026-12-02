import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/auth/current-user';
import { can } from '@/lib/permissions';
import { listDepartmentOptions } from '@/modules/departments/service';
import { createEmployeeAction } from '@/modules/employees/actions';
import { Field, Form, SubmitButton } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/primitives';

export const metadata = { title: 'Add employee' };

export default async function NewEmployeePage() {
  const user = await requireUser();
  if (!can(user, 'employee:manage')) redirect('/employees');
  const departments = await listDepartmentOptions();
  const roles = [{ value: 'EMPLOYEE', label: 'Employee' }, ...(can(user, 'employee:assignRole') ? [{ value: 'HR_MANAGER', label: 'HR Manager' }, { value: 'ADMIN', label: 'Admin' }] : [])];
  return (
    <>
      <PageHeader title="Add employee" />
      <Form action={createEmployeeAction} className="card grid max-w-2xl gap-4 sm:grid-cols-2">
        <Field name="fullName" label="Full name" required />
        <Field name="email" label="Email" type="email" required />
        <Field name="phone" label="Phone" type="tel" />
        <Field name="position" label="Position" required />
        <Field name="departmentId" label="Department" options={[{ value: '', label: 'No department' }, ...departments.map((d) => ({ value: d.id, label: d.label }))]} />
        <Field name="role" label="Role" options={roles} />
        <Field name="dateJoined" label="Date joined" type="date" />
        <Field name="profileImage" label="Profile image URL (optional)" type="url" placeholder="https://" />
        <div className="sm:col-span-2"><Field name="password" label="Temporary password" type="password" required hint="The employee should change this after first sign in." /></div>
        <div className="sm:col-span-2"><SubmitButton>Create employee</SubmitButton></div>
      </Form>
    </>
  );
}
