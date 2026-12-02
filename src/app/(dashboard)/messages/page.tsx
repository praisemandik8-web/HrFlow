import Link from 'next/link';
import { requireUser } from '@/lib/auth/current-user';
import { fmtDateTime } from '@/lib/format';
import { listConversations } from '@/modules/messaging/service';
import { EmptyState, PageHeader } from '@/components/ui/primitives';

export const metadata = { title: 'Messages' };

export default async function MessagesPage() {
  const user = await requireUser();
  const conversations = await listConversations(user);
  return (
    <>
      <PageHeader title="Messages" description="Private chats and departmental communication." actions={<Link href="/messages/new" className="btn-primary">New message</Link>} />
      {conversations.length === 0 ? (
        <EmptyState title="No conversations yet" description="Message a colleague or a whole department to get started." href="/messages/new" cta="New message" />
      ) : (
        <ul className="card divide-y divide-stone-200 p-0 dark:divide-stone-800">
          {conversations.map((c) => (
            <li key={c.id}>
              <Link href={`/messages/${c.id}`} className="block px-4 py-3 hover:bg-stone-50 dark:hover:bg-stone-800/50">
                <div className="flex items-center justify-between gap-3">
                  <p className="truncate text-sm font-medium">{c.label}</p>
                  <span className="muted shrink-0 text-xs">{fmtDateTime(c.lastMessageAt)}</span>
                </div>
                <p className="muted truncate">
                  {c.kind === 'PRIVATE' ? 'Private · ' : 'Department · '}
                  {c.preview ? `${c.preview.sender}: ${c.preview.text || 'Sent an attachment'}` : 'No messages yet'}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
