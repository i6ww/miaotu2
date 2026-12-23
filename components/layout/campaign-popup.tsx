'use client';

import { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Sparkles, X } from 'lucide-react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { isAdminPage, validCampaignUrl, type CampaignPopup } from '@/lib/campaign';
import styles from './campaign-popup.module.css';

const storageKey = 'campaign-popup-dismissed';

export function SitePopup({ value }: { value: CampaignPopup }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const version = JSON.stringify(value);
  useEffect(() => {
    try {
      setOpen(sessionStorage.getItem(storageKey) !== version);
    } catch {
      setOpen(true);
    }
  }, [version]);

  function dismiss() {
    setOpen(false);
    try {
      sessionStorage.setItem(storageKey, version);
    } catch {
      // In-memory dismissal still works when storage is disabled.
    }
  }

  if (!open || !value.enabled || isAdminPage(pathname)) return null;
  return (
    <Dialog.Root open onOpenChange={(next) => { if (!next) dismiss(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <Dialog.Content className={styles.modal} aria-describedby={undefined}>
          <Dialog.Title className="sr-only">{value.title || '\u6d3b\u52a8\u63a8\u5e7f'}</Dialog.Title>
          <PopupCard value={value} onClose={dismiss} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function PopupCard({ value, onClose }: { value: CampaignPopup; onClose?: () => void }) {
  const { image, title, text, button, href } = value;
  const [failed, setFailed] = useState('');
  const showImage = image && (validCampaignUrl(image) || (!onClose && image.startsWith('blob:'))) && failed !== image;
  const lines = text.split('\n').map(line => line.trim()).filter(Boolean);
  const notice = !title && !lines.length && !showImage;
  return (
    <div className={styles.card}>
      <button type="button" aria-label={'\u5173\u95ed\u5e7f\u544a'} className={styles.close} onClick={onClose} disabled={!onClose}>
        <X size={18} />
      </button>
      <div className={styles.scroll}>
        {(showImage || title || notice) && (
          <div className={styles.hero}>
            {showImage && <Image unoptimized width={920} height={460} src={image} alt={title ? '' : '\u6d3b\u52a8\u6d77\u62a5'}
              onError={() => setFailed(image)} />}
            {title && <strong>{title}</strong>}
            {notice && <span>{failed ? '\u56fe\u7247\u52a0\u8f7d\u5931\u8d25' : '\u8bf7\u4e0a\u4f20\u56fe\u7247\u6216\u586b\u5199\u6587\u6848'}</span>}
          </div>
        )}
        {lines.length > 0 && (
          <ul className={styles.lines}>
            {lines.map((line, index) => (
              <li key={index}><Sparkles aria-hidden size={15} /><span>{line}</span></li>
            ))}
          </ul>
        )}
      </div>
      {button && (onClose && href ? (
        <Link className={styles.action} prefetch={false} href={href} onClick={onClose}
          target={href.startsWith('/') ? undefined : '_blank'} rel="noopener noreferrer">{button}</Link>
      ) : <span className={styles.action}>{button}</span>)}
    </div>
  );
}
