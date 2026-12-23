'use client';
import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Box, ImageIcon, ImagePlus, Menu } from 'lucide-react';
import styles from './home.module.css';
import { scenes, useMotion } from './motion';

export function MobileMenu({ children }: { children: ReactNode }) {
  return (
    <details className={styles.menu} onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
    }} onKeyDown={event => {
      if (event.key === 'Escape') event.currentTarget.open = false;
    }}>
      <summary aria-label={'\u5bfc\u822a\u83dc\u5355'}><Menu /></summary>
      <div>{children}</div>
    </details>
  );
}

export function Composer({ signedIn }: { signedIn: boolean }) {
  const { index, running, reduced } = useMotion();
  const [hint, setHint] = useState(0);
  const hints = scenes[index].hints;
  const router = useRouter();

  useEffect(() => {
    const refresh = () => router.refresh();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [router]);

  useEffect(() => {
    if (!running || reduced) return;
    const timer = window.setInterval(() => setHint(i => (i + 1) % hints.length), 4600);
    return () => window.clearInterval(timer);
  }, [running, reduced, hints]);

  return (
    <Link
      id="composer"
      className={styles.composer}
      href={signedIn ? '/image' : '/login'}
      aria-label={signedIn ? '\u8fdb\u5165\u56fe\u7247\u521b\u4f5c' : '\u767b\u5f55\u540e\u8fdb\u5165\u56fe\u7247\u521b\u4f5c'}
      onPointerMove={event => {
        if (reduced || event.pointerType !== 'mouse') return;
        const box = event.currentTarget.getBoundingClientRect();
        event.currentTarget.style.setProperty('--x', event.clientX - box.left + 'px');
        event.currentTarget.style.setProperty('--y', event.clientY - box.top + 'px');
      }}
    >
      <span className={styles.hint} key={index + '-' + hint} aria-hidden>{hints[hint % hints.length]}</span>
      <span className={styles.row} aria-hidden>
        <span className={styles.feature}><ImagePlus />{'\u53c2\u8003\u56fe'}</span>
        <span className={styles.feature}><Box />{'\u6a21\u578b\u9009\u62e9'}</span>
        <span className={styles.action}>
          <ImageIcon />{'\u56fe\u7247\u521b\u4f5c'}
          <span className={styles.send}><ArrowRight /></span>
        </span>
      </span>
    </Link>
  );
}
