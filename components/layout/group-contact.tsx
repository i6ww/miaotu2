'use client';

import Image from 'next/image';
import { Check, Copy } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import styles from './group-contact.module.css';

const groupNumber = '686589543';
const qrCode = '/qq-group.png';

export function GroupContact() {
  const [open, setOpen] = useState<'hover' | 'pinned' | null>(null);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) {
      setCopyState('idle');
      return;
    }
    function dismiss(event: PointerEvent) {
      if (!container.current?.contains(event.target as Node)) setOpen(null);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      if (container.current?.contains(document.activeElement)) trigger.current?.focus();
      setOpen(null);
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  async function copyNumber() {
    try {
      await navigator.clipboard.writeText(groupNumber);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  }

  return (
    <div
      className={styles.contact}
      ref={container}
      onPointerLeave={() => { if (open === 'hover') setOpen(null); }}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(null); }}
    >
      <button
        ref={trigger}
        type="button"
        className={styles.trigger}
        aria-expanded={!!open}
        aria-controls={open ? id : undefined}
        onPointerEnter={event => { if (event.pointerType === 'mouse' && !open) setOpen('hover'); }}
        onClick={() => setOpen(open === 'pinned' ? null : 'pinned')}
      >
        <Image src={qrCode} alt="" width={56} height={56} unoptimized />
        {'QQ\u7fa4'}
      </button>
      {open && (
        <div id={id} className={styles.flyout}>
          <div className={styles.card}>
            <strong>{'\u79d2\u56feAI \u4ea4\u6d41\u7fa4'}</strong>
            <Image src={qrCode} alt={'QQ\u7fa4\u4e8c\u7ef4\u7801'} width={391} height={390} unoptimized />
            <span>{'\u6253\u5f00 QQ \u626b\u7801\u52a0\u7fa4'}</span>
            <div className={styles.number}>
              <b>{groupNumber}</b>
              <button type="button" onClick={copyNumber} aria-live="polite">
                {copyState === 'copied'
                  ? <><Check size={14} />{'\u5df2\u590d\u5236'}</>
                  : <><Copy size={14} />{'\u590d\u5236'}</>}
              </button>
            </div>
            {copyState === 'failed' && <span role="status">{'\u8bf7\u624b\u52a8\u590d\u5236\u7fa4\u53f7'}</span>}
          </div>
        </div>
      )}
    </div>
  );
}
