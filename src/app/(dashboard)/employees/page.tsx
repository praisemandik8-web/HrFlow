import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/auth/current-user';
import { can } from '@/lib/permissions';
import { listDepartmentOptions } from '@/modules/departments/service';
import { employeeFilterSchema } from '@/modules/employees/schemas';
import { listEmployees } from '@/modules/employees/service';
import { Avatar, Badge, EmptyState, PageHeader, Pagination } from '@/components/ui/primitives';

export const metadata = { title: 'Employees' };

type Search = { q?: string; department?: string; status?: string; page?: string };

export default async function EmployeesPage({ searchParams }: { searchParams: Search }) {
  const user = await requireUser();
  if (!can(user, 'employee:read')) redirect(`/employees/${user.id}`);

  const parsed = employeeFilterSchema.safeParse(searchParams);
  const filters = parsed.success ? parsed.data : {};
  const [{ items, total, page, pages }, departments] = await Promise.all([listEmployees(user, filters), listDepartmentOptions()]);
  const filtered = !!(filters.q || filters.department || filters.status);

  return (
    <>
      <PageHeader
        title="Employees"
        description={`${total} ${total === 1 ? 'person' : 'people'}${filtered ? ' match your filters' : ''}`}
        actions={can(user, 'employee:manage') && <Link href="/employees/new" className="btn-primary">Add employee</Link>}
      />
      <form method="get" className="card mb-4 grid gap-3 sm:grid-cols-4" role="search">
        <input name="q" defaultValue={filters.q} placeholder="Search name, email or position" aria-label="Search" className="input sm:col-span-2" />
        <select name="department" defaultValue={filters.department ?? ''} aria-label="Department" className="input">
          <option value="">All departments</option>
          {departments.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
        </select>
        <select name="status" defaultValue={filters.status ?? ''} aria-label="Status" className="input">
          <option value="">Any status</option>
          <option value="ACTIVE">Active</option>
          <option value="ON_LEAVE">On leave</option>
          <option value="INACTIVE">Inactive</option>
        </select>
        <div className="flex gap-2 sm:col-span-4">
          <button className="btn-primary">Apply filters</button>
          {filtered && <Link href="/employees" className="btn-secondary">Clear</Link>}
        </div>
      </form>

      {items.length === 0 ? (
        <EmptyState title={filtered ? 'No employees match your search' : 'No employees yet'} description={filtered ? 'Try different keywords or clear the filters.' : undefined} />
      ) : (
        <div className="card overflow-x-auto p-0">
          <table className="w-full">
            <thead className="border-b border-stone-200 dark:border-stone-800"><tr><th className="th">Name</th><th className="th">Position</th><th className="th">Department</th><th className="th">Status</th></tr></thead>
            <tbody className="divide-y divide-stone-200 dark:divide-stone-800">
              {items.map((e) => (
                <tr key={e.id}>
                  <td className="td">
                    <Link href={`/employees/${e.id}`} className="flex items-center gap-3">
                      <Avatar name={e.fullName} src={e.profileImage} />
                      <span><span className="link block">{e.fullName}</span><span className="muted">{e.email}</span></span>
                    </Link>
                  </td>
                  <td className="td">{e.position}</td>
                  <td className="td">{e.department?.name ?? '—'}</td>
                  <td className="td"><Badge value={e.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={page} pages={pages} basePath="/employees" params={{ q: filters.q, department: filters.department, status: filters.status }} />
    </>
  );
}
