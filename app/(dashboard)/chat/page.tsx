import { redirect } from 'next/navigation';
import { isChatPageEnabled } from '@/lib/chat-page-setting';
import { ChatPage } from '@/components/chat/chat-page';

export default async function Page() {
  if (!(await isChatPageEnabled())) redirect('/image');
  return <ChatPage />;
}
