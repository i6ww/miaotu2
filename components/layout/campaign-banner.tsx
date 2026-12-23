'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowUpRight, X } from 'lucide-react';
import styles from './campaign-banner.module.css';

import { isAdminPage, remainingSeconds, validCampaignUrl, type Campaign } from '@/lib/campaign';

const units = ['\u5929', '\u65f6', '\u5206', '\u79d2'];

function CountdownClock({ seconds }: { seconds: number }) {
  const values = [
    Math.floor(seconds / 86400),
    Math.floor(seconds / 3600) % 24,
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ];

  return (
    <div className={styles.timer} role="timer" aria-label={'\u6d3b\u52a8\u5269\u4f59\u65f6\u95f4'}>
      {values.map((value, index) => (
        <div key={units[index]} className={styles.unit}>
          <div className={styles.clockFace}>
            <span key={value}>{String(value).padStart(2, '0')}</span>
          </div>
          <span className="sr-only">{units[index]}</span>
        </div>
      ))}
    </div>
  );
}

export function CampaignBanner({ value, now }: { value: Campaign; now: number }) {
  const pathname = usePathname();
  const [closed, setClosed] = useState(false);
  if (!value.enabled || closed || isAdminPage(pathname)) return null;
  return <BannerContent value={value} now={now} onClose={() => setClosed(true)} />;
}

export function BannerContent({ value, now, onClose }: {
  value: Campaign;
  now: number;
  onClose?: () => void;
}) {
  const [clock, setClock] = useState(now);
  const { deadline, text, shortText, button, href, image, color } = value;
  const seconds = remainingSeconds(deadline, clock);
  const expired = seconds === 0;
  useEffect(() => {
    if (deadline === null || expired) return;
    setClock(Date.now());
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [deadline, expired]);

  if (expired && onClose) return null;
  const background = image && (validCampaignUrl(image) || (!onClose && image.startsWith('blob:')))
    ? 'linear-gradient(#010b1d55, #010b1d55), url("' + image + '")' : undefined;
  const action = <><span>{button}</span><ArrowUpRight size={15} /></>;
  return (
    <aside
      className={styles.banner}
      data-campaign-banner={onClose ? '' : undefined}
      style={{ backgroundColor: color, backgroundImage: background }}
    >
      {seconds !== null && <CountdownClock seconds={seconds} />}
      <span aria-hidden="true">{'\u2726'}</span>
      <span className={styles.shortCopy}>{shortText || text}</span>
      <div className={styles.promo}>{text}</div>
      {button && (onClose ? (
        <Link href={href} prefetch={false} target={href.startsWith('/') ? undefined : '_blank'} rel="noopener noreferrer">{action}</Link>
      ) : <span className={styles.action}>{action}</span>)}
      <button type="button" disabled={!onClose} aria-label={'\u5173\u95ed\u6d3b\u52a8'} onClick={onClose}><X size={18} /></button>
    </aside>
  );
}
