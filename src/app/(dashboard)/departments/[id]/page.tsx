import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth/current-user';
import { db } from '@/lib/db';
import { NotFoundError } from '@/lib/errors';
import { can } from '@/lib/permissions';
import { objectId } from '@/lib/validation';
import { assignEmployeeAction, moveDepartmentAction, setHeadAction, updateDepartmentAction } from '@/modules/departments/actions';
import { getDepartment, getDescendantIds, listDepartmentOptions } from '@/modules/departments/service';
import { Field, Form, SubmitButton } from '@/components/ui/form';
import { Badge, EmptyState, PageHeader } from '@/components/ui/primitives';

export default async function DepartmentPage({ params }: { params: { id: string } }) {
  const user = await requireUser();
  if (!objectId.safeParse(params.id).success) notFound();
  const dept = await getDepartment(params.id).catch((e) => {
    if (e instanceof NotFoundError) notFound();
    throw e;
  });
  const manage = can(user, 'department:manage');

  const options = manage ? await listDepartmentOptions() : [];
  const descendants = manage ? await getDescendantIds(dept.id) : [];
  const employees = manage
    ? await db.employee.findMany({ where: { status: { not: 'INACTIVE' } }, select: { id: true, fullName: true, departmentId: true }, orderBy: { fullName: 'asc' }, take: 500 })
    : [];
  // A department cannot become its own parent or move under a descendant.
  const parentChoices = options.filter((o) => o.id !== dept.id && !descendants.includes(o.id));

  return (
    <>
      <nav aria-label="Breadcrumb" className="muted mb-2">
        <Link href="/departments" className="link">Departments</Link>
        {dept.ancestors.map((a) => <span key={a.id}> / <Link href={`/departments/${a.id}`} className="link">{a.name}</Link></span>)}
        <span> / {dept.name}</span>
      </nav>
      <PageHeader title={dept.name} description={dept.description ?? undefined} />

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card">
          <h2 className="mb-2">Overview</h2>
          <p className="text-sm">Head: {dept.head ? <Link className="link" href={`/employees/${dept.head.id}`}>{dept.head.fullName}</Link> : <span className="muted">Not assigned</span>}</p>
          <p className="text-sm">Reports to: {dept.ancestors.length ? <Link className="link" href={`/departments/${dept.ancestors[dept.ancestors.length - 1].id}`}>{dept.ancestors[dept.ancestors.length - 1].name}</Link> : <span className="muted">Top level</span>}</p>
          <h2 className="mb-2 mt-4">Child departments</h2>
          {dept.children.length === 0 ? <p className="muted">No child departments.</p> : (
            <ul className="space-y-1">{dept.children.map((c) => <li key={c.id}><Link className="link" href={`/departments/${c.id}`}>{c.name}</Link> <span className="muted">· {c._count.members} members</span></li>)}</ul>
          )}
        </section>

        <section className="card">
          <h2 className="mb-2">Members ({dept.members.length})</h2>
          {dept.members.length === 0 ? <EmptyState title="No members yet" /> : (
            <ul className="divide-y divide-stone-200 dark:divide-stone-800">
              {dept.members.map((m) => (
                <li key={m.id} className="flex items-center justify-between py-2">
                  <Link href={`/employees/${m.id}`} className="text-sm"><span className="link">{m.fullName}</span> <span className="muted">· {m.position}</span></Link>
                  <Badge value={m.status} />
                </li>
              ))}
            </ul>
          )}
        </section>

        {manage && (
          <>
            <section className="card">
              <h2 className="mb-3">Edit details</h2>
              <Form action={updateDepartmentAction}>
                <input type="hidden" name="id" value={dept.id} />
                <Field name="name" label="Name" defaultValue={dept.name} required />
                <Field name="description" label="Description" defaultValue={dept.description ?? ''} rows={3} />
                <SubmitButton>Save changes</SubmitButton>
              </Form>
            </section>
            <div className="space-y-6">
              <section className="card">
                <h2 className="mb-3">Department head</h2>
                <Form action={setHeadAction}>
                  <input type="hidden" name="id" value={dept.id} />
                  <Field name="headId" label="Head" defaultValue={dept.headId ?? ''} options={[{ value: '', label: 'No head' }, ...employees.map((e) => ({ value: e.id, label: e.fullName }))]} />
                  <SubmitButton>Update head</SubmitButton>
                </Form>
              </section>
              <section className="card">
                <h2 className="mb-3">Move in hierarchy</h2>
                <Form action={moveDepartmentAction}>
                  <input type="hidden" name="id" value={dept.id} />
                  <Field name="parentId" label="New parent" defaultValue={dept.parentId ?? ''} options={[{ value: '', label: 'None (top level)' }, ...parentChoices.map((d) => ({ value: d.id, label: d.label }))]} hint="Descendants move with it. Options that would create a cycle are not offered, and the server rejects them too." />
                  <SubmitButton>Move department</SubmitButton>
                </Form>
              </section>
              <section className="card">
                <h2 className="mb-3">Assign employee</h2>
                <Form action={assignEmployeeAction} resetOnSuccess>
                  <input type="hidden" name="id" value={dept.id} />
                  <Field name="employeeId" label="Employee" options={employees.filter((e) => e.departmentId !== dept.id).map((e) => ({ value: e.id, label: e.fullName }))} />
                  <SubmitButton>Assign to department</SubmitButton>
                </Form>
              </section>
            </div>
          </>
        )}
      </div>
    </>
  );
}
