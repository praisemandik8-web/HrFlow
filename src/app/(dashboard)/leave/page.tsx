import { requireUser } from '@/lib/auth/current-user';
import { fmtDay } from '@/lib/format';
import { can } from '@/lib/permissions';
import { toDateKey } from '@/lib/format';
import { cancelLeaveAction, reviewLeaveAction, submitLeaveAction } from '@/modules/leave/actions';
import { leaveFilterSchema } from '@/modules/leave/schemas';
import { listLeaveHistory, listMyLeave, listPendingLeave } from '@/modules/leave/service';
import { Field, Form, SubmitButton } from '@/components/ui/form';
import { Badge, EmptyState, PageHeader } from '@/components/ui/primitives';

export const metadata = { title: 'Leave' };

const TYPES = ['ANNUAL', 'SICK', 'CASUAL', 'MATERNITY', 'PATERNITY', 'UNPAID'].map((t) => ({ value: t, label: t.charAt(0) + t.slice(1).toLowerCase() }));

export default async function LeavePage({ searchParams }: { searchParams: { status?: string } }) {
  const user = await requireUser();
  const reviewer = can(user, 'leave:review');
  const filter = leaveFilterSchema.safeParse(searchParams);
  const status = filter.success ? filter.data.status : undefined;

  const mine = await listMyLeave(user);
  const pending = reviewer ? await listPendingLeave(user) : [];
  const history = reviewer ? await listLeaveHistory(user, status) : [];

  return (
    <>
      <PageHeader title="Leave" />
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="card lg:col-span-1">
          <h2 className="mb-3">Request leave</h2>
          <Form action={submitLeaveAction} resetOnSuccess>
            <Field name="type" label="Leave type" options={TYPES} />
            <Field name="startDate" label="Start date" type="date" defaultValue={toDateKey()} required />
            <Field name="endDate" label="End date" type="date" defaultValue={toDateKey()} required />
            <Field name="reason" label="Reason" rows={3} required />
            <SubmitButton>Submit request</SubmitButton>
          </Form>
        </section>

        <section className="card lg:col-span-2">
          <h2 className="mb-3">My requests</h2>
          {mine.length === 0 ? <EmptyState title="No leave requests yet" description="Submit a request and track its status here." /> : (
            <ul className="divide-y divide-stone-200 dark:divide-stone-800">
              {mine.map((l) => (
                <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div>
                    <p className="text-sm font-medium">{l.type.charAt(0) + l.type.slice(1).toLowerCase()} · {fmtDay(l.startDate)} – {fmtDay(l.endDate)}</p>
                    <p className="muted">{l.reason}</p>
                    {l.reviewedAt && <p className="muted">Reviewed by {l.reviewer?.fullName ?? 'HR'} on {fmtDay(l.reviewedAt)}{l.reviewNote ? ` — ${l.reviewNote}` : ''}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge value={l.status} />
                    {l.status === 'PENDING' && <Form action={cancelLeaveAction} className="inline"><input type="hidden" name="id" value={l.id} /><SubmitButton variant="secondary">Cancel</SubmitButton></Form>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {reviewer && (
        <>
          <section className="card mt-6">
            <h2 className="mb-3">Pending approval ({pending.length})</h2>
            {pending.length === 0 ? <p className="muted">No requests are waiting for review.</p> : (
              <ul className="divide-y divide-stone-200 dark:divide-stone-800">
                {pending.map((l) => (
                  <li key={l.id} className="py-3">
                    <p className="text-sm font-medium">{l.requester.fullName} <span className="muted">· {l.requester.department?.name ?? 'No department'}</span></p>
                    <p className="text-sm">{l.type.charAt(0) + l.type.slice(1).toLowerCase()} · {fmtDay(l.startDate)} – {fmtDay(l.endDate)}</p>
                    <p className="muted mb-2">{l.reason}</p>
                    {l.requester.id === user.id ? <p className="muted">You cannot review your own request.</p> : (
                      <Form action={reviewLeaveAction} className="flex flex-wrap items-start gap-2">
                        <input type="hidden" name="id" value={l.id} />
                        <input name="note" placeholder="Note (optional)" aria-label="Review note" className="input max-w-xs" />
                        <button name="decision" value="APPROVED" className="btn-primary">Approve</button>
                        <button name="decision" value="REJECTED" className="btn-danger">Reject</button>
                      </Form>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card mt-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2>Review history</h2>
              <form method="get" className="flex gap-2">
                <select name="status" defaultValue={status ?? ''} aria-label="Status" className="input">
                  <option value="">All reviewed</option><option value="APPROVED">Approved</option><option value="REJECTED">Rejected</option><option value="CANCELLED">Cancelled</option>
                </select>
                <button className="btn-secondary">Filter</button>
              </form>
            </div>
            {history.length === 0 ? <p className="muted">No matching requests.</p> : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead><tr><th className="th">Employee</th><th className="th">Dates</th><th className="th">Status</th><th className="th">Reviewer</th></tr></thead>
                  <tbody className="divide-y divide-stone-200 dark:divide-stone-800">
                    {history.map((l) => (
                      <tr key={l.id}><td className="td">{l.requester.fullName}</td><td className="td">{fmtDay(l.startDate)} – {fmtDay(l.endDate)}</td><td className="td"><Badge value={l.status} /></td><td className="td">{l.reviewer?.fullName ?? '—'}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </>
  );
}
