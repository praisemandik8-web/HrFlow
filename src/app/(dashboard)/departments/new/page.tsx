import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/auth/current-user';
import { can } from '@/lib/permissions';
import { db } from '@/lib/db';
import { createDepartmentAction } from '@/modules/departments/actions';
import { listDepartmentOptions } from '@/modules/departments/service';
import { Field, Form, SubmitButton } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/primitives';

export const metadata = { title: 'New department' };

export default async function NewDepartmentPage() {
  const user = await requireUser();
  if (!can(user, 'department:manage')) redirect('/departments');
  const [departments, employees] = await Promise.all([
    listDepartmentOptions(),
    db.employee.findMany({ where: { status: { not: 'INACTIVE' } }, select: { id: true, fullName: true }, orderBy: { fullName: 'asc' }, take: 500 }),
  ]);
  return (
    <>
      <PageHeader title="New department" />
      <Form action={createDepartmentAction} className="card max-w-xl space-y-4">
        <Field name="name" label="Name" required />
        <Field name="description" label="Description" rows={3} />
        <Field name="parentId" label="Parent department" options={[{ value: '', label: 'None (top level)' }, ...departments.map((d) => ({ value: d.id, label: d.label }))]} />
        <Field name="headId" label="Department head" options={[{ value: '', label: 'Assign later' }, ...employees.map((e) => ({ value: e.id, label: e.fullName }))]} />
        <SubmitButton>Create department</SubmitButton>
      </Form>
    </>
  );
}
