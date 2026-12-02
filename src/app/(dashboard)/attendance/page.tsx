import { requireUser } from '@/lib/auth/current-user';
import { fmtTime, toDateKey } from '@/lib/format';
import { can } from '@/lib/permissions';
import { clockInAction, clockOutAction } from '@/modules/attendance/actions';
import { getHistory, getOrgToday, getTodayRecord, getTrend } from '@/modules/attendance/service';
import { Form, SubmitButton } from '@/components/ui/form';
import { Badge, EmptyState, PageHeader, Stat } from '@/components/ui/primitives';
import { dateKey } from '@/lib/validation';

export const metadata = { title: 'Attendance' };

export default async function AttendancePage({ searchParams }: { searchParams: { from?: string; to?: string } }) {
  const user = await requireUser();
  const from = dateKey.safeParse(searchParams.from).success ? searchParams.from : undefined;
  const to = dateKey.safeParse(searchParams.to).success ? searchParams.to : undefined;
  const rangeInvalid = !!(from && to && from > to);

  const [today, history] = await Promise.all([getTodayRecord(user.id), rangeInvalid ? Promise.resolve([]) : getHistory(user.id, from, to)]);
  const org = can(user, 'attendance:viewAll') ? { today: await getOrgToday(user), trend: await getTrend(user, 14) } : null;
  const state = !today ? 'NOT_IN' : today.clockOut ? 'OUT' : 'IN';

  return (
    <>
      <PageHeader title="Attendance" description={toDateKey()} />

      <section className="card mb-6" aria-label="Today">
        <h2>Today</h2>
        <p className="muted mt-1">
          {state === 'NOT_IN' && 'You have not clocked in yet.'}
          {state === 'IN' && today && `Clocked in at ${fmtTime(today.clockIn)}.`}
          {state === 'OUT' && today?.clockOut && `Worked ${fmtTime(today.clockIn)} – ${fmtTime(today.clockOut)}. See you tomorrow.`}
        </p>
        <div className="mt-3 flex gap-3">
          {state === 'NOT_IN' && <Form action={clockInAction}><SubmitButton>Clock in</SubmitButton></Form>}
          {state === 'IN' && <Form action={clockOutAction}><SubmitButton>Clock out</SubmitButton></Form>}
        </div>
      </section>

      {org && (
        <section className="mb-6 space-y-4" aria-label="Organisation attendance">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Stat label="Present today" value={org.today.present.length} />
            <Stat label="Not clocked out" value={org.today.notClockedOut.length} />
            <Stat label="Absent" value={org.today.absentCount} />
            <Stat label="On approved leave" value={org.today.onLeaveCount} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="card">
              <h2 className="mb-2">Still clocked in</h2>
              {org.today.notClockedOut.length === 0 ? <p className="muted">Everyone who clocked in has clocked out.</p> : (
                <ul className="space-y-1 text-sm">{org.today.notClockedOut.map((r) => <li key={r.employeeId}>{r.employee.fullName} <span className="muted">since {fmtTime(r.clockIn)}</span></li>)}</ul>
              )}
            </div>
            <div className="card">
              <h2 className="mb-2">Absent today</h2>
              {org.today.absent.length === 0 ? <p className="muted">No one is absent.</p> : (
                <ul className="space-y-1 text-sm">{org.today.absent.map((e) => <li key={e.id}>{e.fullName} <span className="muted">{e.department?.name ?? ''}</span></li>)}</ul>
              )}
            </div>
          </div>
          <div className="card">
            <h2 className="mb-3">Trend, last 14 days</h2>
            <div className="flex h-28 items-end gap-1.5" role="img" aria-label="Employees present per day">
              {(() => {
                const max = Math.max(1, ...org.trend.map((t) => t.count));
                return org.trend.map((t) => <div key={t.date} title={`${t.date}: ${t.count}`} className="flex-1 rounded-t bg-teal-600" style={{ height: `${(t.count / max) * 100}%`, minHeight: 2 }} />);
              })()}
            </div>
          </div>
        </section>
      )}

      <section className="card" aria-label="My history">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <h2>My history</h2>
          <form method="get" className="flex flex-wrap items-end gap-2">
            <label className="text-sm">From <input type="date" name="from" defaultValue={from} className="input mt-1" /></label>
            <label className="text-sm">To <input type="date" name="to" defaultValue={to} className="input mt-1" /></label>
            <button className="btn-secondary">Filter</button>
          </form>
        </div>
        {rangeInvalid ? (
          <p role="alert" className="text-sm text-red-700">The start date must be before the end date.</p>
        ) : history.length === 0 ? (
          <EmptyState title="No attendance records" description={from || to ? 'Nothing recorded in this period.' : 'Clock in to create your first record.'} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead><tr><th className="th">Date</th><th className="th">Clock in</th><th className="th">Clock out</th><th className="th">Status</th></tr></thead>
              <tbody className="divide-y divide-stone-200 dark:divide-stone-800">
                {history.map((r) => (
                  <tr key={r.id}><td className="td">{r.date}</td><td className="td">{fmtTime(r.clockIn)}</td><td className="td">{r.clockOut ? fmtTime(r.clockOut) : '—'}</td><td className="td"><Badge value={r.clockOut ? 'ACTIVE' : r.date === toDateKey() ? 'PENDING' : 'REJECTED'} /></td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
