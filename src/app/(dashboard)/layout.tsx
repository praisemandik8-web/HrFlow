import { requireUser } from '@/lib/auth/current-user';
import { can } from '@/lib/permissions';
import { logoutAction } from '@/modules/auth/actions';
import { NavLinks } from '@/components/layout/nav-links';
import { Badge } from '@/components/ui/primitives';

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  // UI visibility only; every operation re-checks permissions on the server.
  const items = [
    { href: '/dashboard', label: 'Dashboard' },
    { href: '/employees', label: can(user, 'employee:read') ? 'Employees' : 'My profile' },
    { href: '/departments', label: 'Departments' },
    { href: '/attendance', label: 'Attendance' },
    { href: '/leave', label: 'Leave' },
    { href: '/messages', label: 'Messages' },
  ];
  return (
    <div className="min-h-screen md:flex">
      <aside className="border-b border-stone-200 bg-white p-3 dark:border-stone-800 dark:bg-stone-900 md:w-60 md:shrink-0 md:border-b-0 md:border-r md:p-4">
        <div className="mb-3 flex items-center justify-between md:mb-6 md:block">
          <p className="text-lg font-semibold tracking-tight">HRFlow</p>
          <form action={logoutAction} className="md:hidden"><button className="btn-secondary">Sign out</button></form>
        </div>
        <NavLinks items={items} />
        <div className="mt-6 hidden border-t border-stone-200 pt-4 dark:border-stone-800 md:block">
          <p className="truncate text-sm font-medium">{user.fullName}</p>
          <p className="muted truncate">{user.email}</p>
          <div className="mt-2"><Badge value={user.role} /></div>
          <form action={logoutAction} className="mt-3"><button className="btn-secondary w-full">Sign out</button></form>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-4 md:p-8"><div className="mx-auto max-w-5xl">{children}</div></main>
    </div>
  );
}
