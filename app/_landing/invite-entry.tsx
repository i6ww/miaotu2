'use client';

import { useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { rememberInvite } from '@/lib/invite-browser';

export function InviteEntry() {
  const ref = useSearchParams().get('ref');
  useEffect(() => {
    if (ref) void rememberInvite(ref);
  }, [ref]);
  return null;
}
