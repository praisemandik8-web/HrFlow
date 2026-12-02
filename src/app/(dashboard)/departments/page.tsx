import Link from 'next/link';
import { requireUser } from '@/lib/auth/current-user';
import { can } from '@/lib/permissions';
import { getDepartmentTree, type DepartmentNode } from '@/modules/departments/service';
import { EmptyState, PageHeader } from '@/components/ui/primitives';

export const metadata = { title: 'Departments' };

function Branch({ node }: { node: DepartmentNode }) {
  return (
    <li>
      <Link href={`/departments/${node.id}`} className="my-1 flex flex-wrap items-baseline gap-x-3 rounded-md px-2 py-1.5 hover:bg-stone-100 dark:hover:bg-stone-800">
        <span className="font-medium">{node.name}</span>
        <span className="muted">{node.headName ? `Head: ${node.headName}` : 'No head assigned'} · {node.memberCount} {node.memberCount === 1 ? 'member' : 'members'}</span>
      </Link>
      {node.children.length > 0 && (
        <ul className="ml-3 border-l border-stone-300 pl-4 dark:border-stone-700">
          {node.children.map((c) => <Branch key={c.id} node={c} />)}
        </ul>
      )}
    </li>
  );
}

export default async function DepartmentsPage() {
  const user = await requireUser();
  const tree = await getDepartmentTree();
  return (
    <>
      <PageHeader title="Departments" description="The organisation's structure, from the top down." actions={can(user, 'department:manage') && <Link href="/departments/new" className="btn-primary">New department</Link>} />
      {tree.length === 0 ? (
        <EmptyState title="No departments yet" description="Create the first department to start building the hierarchy." {...(can(user, 'department:manage') ? { href: '/departments/new', cta: 'Create department' } : {})} />
      ) : (
        <div className="card"><ul>{tree.map((n) => <Branch key={n.id} node={n} />)}</ul></div>
      )}
    </>
  );
}
