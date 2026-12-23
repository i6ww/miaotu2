import { redirect } from 'next/navigation';
import { legacyLink } from '@/lib/studio-navigation';

export default function Page({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  redirect(legacyLink('/gallery', searchParams));
}
