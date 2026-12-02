import { requireUser } from '@/lib/auth/current-user';
import { getRecipientDirectory } from '@/modules/messaging/service';
import { NewConversationForm } from '@/components/messages/new-conversation-form';
import { PageHeader } from '@/components/ui/primitives';

export const metadata = { title: 'New message' };

export default async function NewMessagePage() {
  const user = await requireUser();
  const dir = await getRecipientDirectory(user);
  return (
    <>
      <PageHeader title="New message" />
      <NewConversationForm employees={dir.employees} departments={dir.departments} speakable={dir.speakable} />
    </>
  );
}
