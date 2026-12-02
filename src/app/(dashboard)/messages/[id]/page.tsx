import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth/current-user';
import { NotFoundError } from '@/lib/errors';
import { objectId } from '@/lib/validation';
import { getConversationForUser, listMessages } from '@/modules/messaging/service';
import { MessageThread } from '@/components/messages/message-thread';

export default async function ConversationPage({ params }: { params: { id: string } }) {
  const user = await requireUser();
  if (!objectId.safeParse(params.id).success) notFound();
  try {
    const [conv, messages] = await Promise.all([getConversationForUser(user, params.id), listMessages(user, params.id)]);
    return (
      <>
        <div className="mb-4">
          <Link href="/messages" className="link text-sm">← All messages</Link>
          <h1 className="mt-1">{conv.label}</h1>
          <p className="muted">{conv.kind === 'PRIVATE' ? 'Private conversation. Only the two participants can read it.' : 'Departmental conversation. Visible to the departments involved and their heads.'}</p>
        </div>
        <MessageThread conversationId={conv.id} initialMessages={messages} currentUserId={user.id} senderOptions={conv.senderOptions} />
      </>
    );
  } catch (e) {
    if (e instanceof NotFoundError) notFound();
    throw e;
  }
}
