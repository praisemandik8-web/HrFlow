import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth/current-user';
import { NotFoundError } from '@/lib/errors';
import { fmtDay } from '@/lib/format';
import { can } from '@/lib/permissions';
import { objectId } from '@/lib/validation';
import { listDepartmentOptions } from '@/modules/departments/service';
import { deactivateEmployeeAction, reactivateEmployeeAction, updateEmployeeAction } from '@/modules/employees/actions';
import { getEmployee } from '@/modules/employees/service';
import { Field, Form, SubmitButton } from '@/components/ui/form';
import { Avatar, Badge, PageHeader } from '@/components/ui/primitives';

export default async function EmployeePage({ params }: { params: { id: string } }) {
  const user = await requireUser();
  if (!objectId.safeParse(params.id).success) notFound();
  const employee = await getEmployee(user, params.id).catch((e) => {
    if (e instanceof NotFoundError) notFound();
    throw e;
  });
  const canManage = can(user, 'employee:manage') && !(employee.role === 'ADMIN' && user.role !== 'ADMIN');
  const departments = canManage ? await listDepartmentOptions() : [];
  const isSelf = employee.id === user.id;

  return (
    <>
      <PageHeader
        title={employee.fullName}
        description={employee.position}
        actions={!isSelf && employee.status !== 'INACTIVE' && <Link href="/messages/new" className="btn-secondary">Send message</Link>}
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="card lg:col-span-1">
          <div className="flex items-center gap-3"><Avatar name={employee.fullName} src={employee.profileImage} /><div className="flex gap-2"><Badge value={employee.status} /><Badge value={employee.role} /></div></div>
          <dl className="mt-4 space-y-3 text-sm">
            <div><dt className="muted">Email</dt><dd>{employee.email}</dd></div>
            <div><dt className="muted">Phone</dt><dd>{employee.phone ?? '—'}</dd></div>
            <div><dt className="muted">Department</dt><dd>{employee.department ? <Link className="link" href={`/departments/${employee.department.id}`}>{employee.department.name}</Link> : '—'}</dd></div>
            <div><dt className="muted">Date joined</dt><dd>{fmtDay(employee.dateJoined)}</dd></div>
            {employee.headOf.length > 0 && <div><dt className="muted">Heads</dt><dd>{employee.headOf.map((d) => d.name).join(', ')}</dd></div>}
            {employee.deactivatedAt && <div><dt className="muted">Deactivated</dt><dd>{fmtDay(employee.deactivatedAt)}</dd></div>}
          </dl>
        </section>

        {canManage && (
          <section className="space-y-6 lg:col-span-2">
            <div className="card">
              <h2 className="mb-4">Edit details</h2>
              <Form action={updateEmployeeAction} className="grid gap-4 sm:grid-cols-2">
                <input type="hidden" name="id" value={employee.id} />
                <Field name="fullName" label="Full name" defaultValue={employee.fullName} required />
                <Field name="email" label="Email" type="email" defaultValue={employee.email} required />
                <Field name="phone" label="Phone" type="tel" defaultValue={employee.phone ?? ''} />
                <Field name="position" label="Position" defaultValue={employee.position} required />
                <Field name="departmentId" label="Department" defaultValue={employee.departmentId ?? ''} options={[{ value: '', label: 'No department' }, ...departments.map((d) => ({ value: d.id, label: d.label }))]} />
                <Field name="role" label="Role" defaultValue={employee.role} options={can(user, 'employee:assignRole') ? [{ value: 'EMPLOYEE', label: 'Employee' }, { value: 'HR_MANAGER', label: 'HR Manager' }, { value: 'ADMIN', label: 'Admin' }] : [{ value: employee.role, label: employee.role.replace('_', ' ') }]} />
                <Field name="status" label="Employment status" defaultValue={employee.status === 'ON_LEAVE' ? 'ON_LEAVE' : 'ACTIVE'} options={[{ value: 'ACTIVE', label: 'Active' }, { value: 'ON_LEAVE', label: 'On leave' }]} />
                <Field name="dateJoined" label="Date joined" type="date" defaultValue={employee.dateJoined.toISOString().slice(0, 10)} />
                <div className="sm:col-span-2"><Field name="profileImage" label="Profile image URL" type="url" defaultValue={employee.profileImage ?? ''} /></div>
                <div className="sm:col-span-2"><SubmitButton>Save changes</SubmitButton></div>
              </Form>
            </div>

            {!isSelf && (
              <div className="card">
                <h2>{employee.status === 'INACTIVE' ? 'Reactivate' : 'Deactivate'}</h2>
                <p className="muted mb-3 mt-1">
                  {employee.status === 'INACTIVE'
                    ? 'Restores access. Their history was never removed.'
                    : 'Blocks sign-in and removes them as a department head. Attendance, leave, messages and activity are kept.'}
                </p>
                <Form action={employee.status === 'INACTIVE' ? reactivateEmployeeAction : deactivateEmployeeAction}>
                  <input type="hidden" name="id" value={employee.id} />
                  <SubmitButton variant={employee.status === 'INACTIVE' ? 'primary' : 'danger'}>{employee.status === 'INACTIVE' ? 'Reactivate employee' : 'Deactivate employee'}</SubmitButton>
                </Form>
              </div>
            )}
          </section>
        )}
      </div>
    </>
  );
}
