'use client';

import { useEffect, useRef, useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import { Copy, Download, Gift, Link2, RefreshCw } from 'lucide-react';
import { useSiteConfig } from '@/components/providers/site-config-provider';
import { InviteRecords } from '@/components/invite-records';
import type { InvitePolicy } from '@/lib/invite-policy';
import type { InviteReport } from '@/lib/invite-report';
import styles from '../account.module.css';

type Data = { enabled: boolean; code: string; policy: InvitePolicy; report: InviteReport };

export default function InvitePage() {
  const config = useSiteConfig();
  const [data, setData] = useState<Data>();
  const [page, setPage] = useState(1);
  const [refresh, reload] = useState(0);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const qr = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!config.inviteEnabled) return;
    const controller = new AbortController();
    setFailed(false);
    fetch('/api/user/invite-code?page=' + page, { signal: controller.signal, cache: 'no-store' })
      .then(res => { if (!res.ok) throw new Error(); return res.json(); })
      .then(result => { if (!controller.signal.aborted) setData(result); })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [page, refresh, config.inviteEnabled]);

  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      setMessage(label + '\u5df2\u590d\u5236');
    } catch { setMessage('\u590d\u5236\u5931\u8d25\uff0c\u8bf7\u624b\u52a8\u9009\u4e2d\u5e76\u590d\u5236'); }
  }

  function download() {
    if (!qr.current) return;
    const a = document.createElement('a');
    a.href = qr.current.toDataURL('image/png');
    a.download = 'miaotu-invite.png';
    a.click();
  }

  if (!config.inviteEnabled) return <div className={styles.empty}>{'\u9080\u8bf7\u529f\u80fd\u6682\u672a\u5f00\u542f'}</div>;
  if (failed) return <button className={styles.empty} onClick={() => reload(n => n + 1)}>{'\u52a0\u8f7d\u5931\u8d25\uff0c\u70b9\u51fb\u91cd\u8bd5'}</button>;
  if (!data) return <div className={styles.empty}>{'\u6b63\u5728\u52a0\u8f7d\u9080\u8bf7\u8bb0\u5f55\u2026'}</div>;
  const { code, policy, report, enabled } = data;
  const url = window.location.origin + '/?ref=' + code;
  const rewards = config.inviteRewardEnabled;
  const trigger = { registration: '\u6ce8\u518c\u6210\u529f', creation: '\u9996\u6b21\u6210\u529f\u521b\u4f5c\u56fe\u7247\u6216\u89c6\u9891', payment: '\u9996\u6b21\u5728\u7ebf\u5145\u503c\u6210\u529f' }[policy.trigger];
  const benefit = rewards && config.inviteeBonusPoints ? '\u901a\u8fc7\u6211\u7684\u9080\u8bf7\u6ce8\u518c\uff0c\u989d\u5916\u83b7\u5f97 ' + config.inviteeBonusPoints + ' \u79ef\u5206\u3002' : '';
  const text = [policy.shareText || '\u9080\u8bf7\u4f60\u4f53\u9a8c\u79d2\u56feAI\uff0c\u4e00\u8d77\u521b\u4f5c\u56fe\u7247\u548c\u89c6\u9891\u3002', benefit, '\u9080\u8bf7\u7801 ' + code, url].filter(Boolean).join('\n');

  return <div className={styles.page}>
    <div className={styles.heading}><h1><Gift />{'\u9080\u8bf7\u597d\u53cb'}</h1>
      <button className="ml-auto flex items-center gap-2 text-sm" onClick={() => reload(n => n + 1)}><RefreshCw size={16} />{'\u5237\u65b0'}</button>
    </div>
    <div className="space-y-5">
      {enabled ? <section className="flex flex-col items-center gap-6 rounded-2xl border border-sky-500/30 bg-gradient-to-br from-sky-500/10 to-card p-5 sm:p-7 md:flex-row">
        <div className="min-w-0 flex-1 space-y-4">
          <h2>{'\u6211\u7684\u4e13\u5c5e\u9080\u8bf7\u7801'}</h2>
          <div className="flex flex-wrap items-center gap-4">
            <strong className="select-all font-mono text-3xl tracking-widest text-sky-700 dark:text-sky-300">{code}</strong>
            <button className={styles.outline} onClick={() => copy(code, '\u9080\u8bf7\u7801')}><Copy size={16} />{'\u590d\u5236'}</button>
          </div>
          <p className="break-all text-sm text-muted-foreground">{url}</p>
          <div className="flex flex-wrap gap-3">
            <button className={styles.primary} onClick={() => copy(url, '\u94fe\u63a5')}><Link2 size={17} />{'\u590d\u5236\u94fe\u63a5'}</button>
            <button className={styles.outline} onClick={() => copy(text, '\u6587\u6848')}>{'\u590d\u5236\u9080\u8bf7\u6587\u6848'}</button>
          </div>
          <p role="status" className="text-sm text-muted-foreground">{message || '\u6c38\u4e45\u6709\u6548\uff0c\u53ef\u53cd\u590d\u5206\u4eab\u3002\u597d\u53cb\u4ec5\u5728\u6ce8\u518c\u65f6\u7ed1\u5b9a\u4e00\u4f4d\u9080\u8bf7\u4eba\u3002'}</p>
        </div>
        <div className="flex flex-col items-center gap-3">
          <QRCodeCanvas ref={qr} value={url} size={320} marginSize={4} style={{ width: 144, height: 144, borderRadius: 12 }} />
          <button className="flex items-center gap-2 text-sm" onClick={download}><Download size={16} />{'\u4e0b\u8f7d\u4e8c\u7ef4\u7801'}</button>
        </div>
      </section> : <p>{'\u5f53\u524d\u8d26\u53f7\u7684\u9080\u8bf7\u8d44\u683c\u5df2\u6682\u505c'}</p>}
      {enabled && <div className="space-y-1 text-sm leading-6 text-muted-foreground">
        {rewards ? <>
          <p>{'\u597d\u53cb\u6ce8\u518c\u83b7 '}{config.inviteeBonusPoints}{' \u79ef\u5206\uff0c\u597d\u53cb'}{trigger}{'\u540e\u4f60\u53ef\u83b7 '}{config.inviterBonusPoints}{' \u79ef\u5206\u3002'}</p>
          <p>{'\u9080\u8bf7\u5956\u52b1\u4eba\u6570\u4e0a\u9650\uff0c\u6bcf\u65e5 '}{policy.dailyLimit || '\u4e0d\u9650'}{'\uff0c\u6bcf\u6708 '}{policy.monthlyLimit || '\u4e0d\u9650'}{'\u3002\u8d85\u8fc7\u4e0a\u9650\u4ecd\u8bb0\u5f55\u9080\u8bf7\u3002'}</p>
          {!!policy.firstPaymentPoints && <p>{'\u597d\u53cb\u9996\u6b21\u5728\u7ebf\u5145\u503c\u989d\u5916\u5956\u52b1 '}{policy.firstPaymentPoints}{' \u79ef\u5206\u3002'}</p>}
          {!!policy.rebatePercent && <p>{'\u6bcf\u7b14\u5728\u7ebf\u5145\u503c\u6309\u5230\u8d26\u79ef\u5206\u7684 '}{policy.rebatePercent}{'% \u8fd4\u79ef\u5206\uff0c\u5411\u4e0b\u53d6\u6574\u3002'}</p>}
        </> : <p>{'\u5f53\u524d\u4ec5\u8bb0\u5f55\u9080\u8bf7\u5173\u7cfb\uff0c\u6682\u65e0\u79ef\u5206\u5956\u52b1\u3002'}</p>}
      </div>}
      <InviteRecords report={report} page={page} change={setPage} />
    </div>
  </div>;
}
