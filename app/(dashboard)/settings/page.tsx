import { redirect } from 'next/navigation';

export default function SettingsPage() {
  redirect('/image?account=security');
}
