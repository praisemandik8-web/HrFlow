import Link from 'next/link';
import { requireUser } from '@/lib/auth/current-user';
import { fmtDateTime, fmtTime, humanize } from '@/lib/format';
import { getDashboard } from '@/modules/dashboard/service';
import { EmptyState, PageHeader, Stat } from '@/components/ui/primitives';

export const metadata = { title: 'Dashboard' };

export default async function DashboardPage() {
  const user = await requireUser();
  const { org, activities, messages, today, myPending } = await getDashboard(user);
  const max = org ? Math.max(1, ...org.trend.map((t) => t.count)) : 1;

  return (
    <>
      <PageHeader title={`Hello, ${user.fullName.split(' ')[0]}`} description={org ? 'Organisation overview for today.' : 'Your day at a glance.'} />

      {org ? (
        <section aria-label="Organisation statistics" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Stat label="Active employees" value={org.totalEmployees} />
          <Stat label="Present today" value={org.presentToday} hint={`${org.notClockedOut} not clocked out`} />
          <Stat label="Pending leave requests" value={org.pendingLeave} />
          <Stat label="Departments" value={org.totalDepartments} />
          <Stat label="Absent today" value={org.absent} />
          <Stat label="On approved leave" value={org.onLeaveToday} />
        </section>
      ) : (
        <section aria-label="My status" className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Stat label="Attendance today" value={today ? (today.clockOut ? 'Clocked out' : 'Clocked in') : 'Not clocked in'} hint={today ? `In at ${fmtTime(today.clockIn)}` : undefined} />
          <Stat label="My pending leave requests" value={myPending} />
        </section>
      )}

      {org && (
        <section className="card mt-6" aria-label="Attendance trend">
          <h2>Attendance, last 7 days</h2>
          <div className="mt-4 flex h-32 items-end gap-3" role="img" aria-label="Bar chart of employees present per day">
            {org.trend.map((t) => (
              <div key={t.date} className="flex flex-1 flex-col items-center gap-1">
                <span className="text-xs tabular-nums">{t.count}</span>
                <div className="w-full rounded-t bg-teal-600" style={{ height: `${(t.count / max) * 100}%`, minHeight: 2 }} />
                <span className="muted text-xs">{t.date.slice(5)}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="card">
          <div className="mb-3 flex items-center justify-between"><h2>Recent messages</h2><Link href="/messages" className="link text-sm">Open inbox</Link></div>
          {messages.length === 0 ? (
            <EmptyState title="No conversations yet" href="/messages/new" cta="Send a message" />
          ) : (
            <ul className="divide-y divide-stone-200 dark:divide-stone-800">
              {messages.map((m) => (
                <li key={m.id} className="py-2">
                  <Link href={`/messages/${m.id}`} className="block">
                    <p className="text-sm font-medium">{m.label}</p>
                    <p className="muted truncate">{m.preview ? `${m.preview.sender}: ${m.preview.text || 'Sent an attachment'}` : 'No messages'}</p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card">
          <h2 className="mb-3">{org ? 'Recent activity' : 'My recent activity'}</h2>
          {activities.length === 0 ? (
            <p className="muted">Nothing has happened yet.</p>
          ) : (
            <ul className="divide-y divide-stone-200 dark:divide-stone-800">
              {activities.map((a) => (
                <li key={a.id} className="py-2">
                  <p className="text-sm">{humanize(a.action)}</p>
                  <p className="muted">{a.actor?.fullName ?? 'System'} · {fmtDateTime(a.createdAt)}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
