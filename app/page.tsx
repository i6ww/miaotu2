import { InviteEntry } from './_landing/invite-entry';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { ImageIcon, UserRound, Video, Workflow } from 'lucide-react';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getPublicSiteConfig } from '@/lib/site-config';
import BackgroundVideo from './_landing/background-video';
import { LandingMotion } from './_landing/motion';
import Wordmark from './_landing/wordmark';
import { Composer, MobileMenu } from './_landing/controls';
import styles from './_landing/home.module.css';

const brand = '\u79d2\u56feAI';

export const metadata: Metadata = {
  title: brand + ' - AI \u56fe\u7247\u4e0e\u89c6\u9891\u521b\u4f5c',
  description: '\u4f7f\u7528\u79d2\u56feAI\uff0c\u5c06\u6587\u5b57\u548c\u53c2\u8003\u56fe\u8f6c\u5316\u4e3a\u56fe\u7247\u4e0e\u89c6\u9891\u3002',
};

export default async function LandingPage({ searchParams }: { searchParams: { ref?: string | string[] } }) {
  const ref = typeof searchParams.ref === 'string' && /^[a-z0-9]{8}$/i.test(searchParams.ref) ? searchParams.ref : '';
  const [session, config] = await Promise.all([getServerSession(authOptions), getPublicSiteConfig()]);
  const signedIn = Boolean(session?.user);
  const links = (
    <>
      <Link href="/image"><ImageIcon aria-hidden />{'\u56fe\u7247\u521b\u4f5c'}</Link>
      <Link href="/video"><Video aria-hidden />{'\u89c6\u9891\u521b\u4f5c'}</Link>
      <Link href="/workspace"><Workflow aria-hidden />{'\u5de5\u4f5c\u6d41'}</Link>
    </>
  );

  return (
    <LandingMotion>
      <BackgroundVideo />
      <header className={styles.header}>
        <Link href="/" className={styles.brand}>
          <Image src="/landing/mark.svg" width={40} height={29} alt="" />
          {brand}
        </Link>
        <nav className={styles.nav} aria-label="Main">
          <div className={styles.tools}>{links}</div>
          {!signedIn && config.registerEnabled && (
            <Link className={styles.login} href="/login">
              <UserRound aria-hidden />{'\u767b\u5f55'}
            </Link>
          )}
          <Link className={styles.start} href={signedIn ? '/image' : config.registerEnabled
            ? (ref && config.inviteEnabled ? '/register?ref=' + ref : '/register') : '/login'}>
            {signedIn ? '\u8fdb\u5165\u5de5\u4f5c\u53f0' : config.registerEnabled ? '\u5f00\u59cb\u4f7f\u7528' : '\u767b\u5f55'}
          </Link>
          <MobileMenu>{links}</MobileMenu>
        </nav>
      </header>
      <main className={styles.hero}>
        {!signedIn && config.inviteEnabled && <Suspense fallback={null}><InviteEntry /></Suspense>}
        <div className={styles.content}>
          <Wordmark brand={brand} subtitle={config.siteSubDescription?.trim()} />
          <Composer signedIn={signedIn} />
        </div>
      </main>
    </LandingMotion>
  );
}
