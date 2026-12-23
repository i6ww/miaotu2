'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRecharge } from '../recharge/recharge-context';
import { Check, Copy, Gift, Loader2, RefreshCw, Ticket, Users } from 'lucide-react';
import { useSiteConfig } from '@/components/providers/site-config-provider';
import { formatBalance } from '@/lib/utils';
import styles from '../account.module.css';

export default function InvitePage() {
  const config = useSiteConfig();
  const { refreshBalance } = useRecharge();
  const [myCode, setMyCode] = useState('');
  const [loading, setLoading] = useState(true);
  const [disabled, setDisabled] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [copyStatus, setCopyStatus] = useState('');
  const [input, setInput] = useState('');
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!config.inviteEnabled) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function loadCode() {
      setLoading(true);
      setCopyStatus('');
      try {
        const response = await fetch('/api/user/invite-code', { cache: 'no-store', signal });
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (signal.aborted) return;
        setDisabled(data.enabled === false);
        setMyCode(data.code || '');
      } catch {
        if (!signal.aborted) setMyCode('');
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }
    void loadCode();
    return () => controller.abort();
  }, [config.inviteEnabled, refresh]);

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(myCode);
      setCopyStatus('\u5df2\u590d\u5236\u9080\u8bf7\u7801');
    } catch {
      setCopyStatus('\u590d\u5236\u5931\u8d25\uff0c\u8bf7\u9009\u4e2d\u9080\u8bf7\u7801\u624b\u52a8\u590d\u5236');
    }
  }

  async function submitCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !input.trim()) return;
    setPending(true);
    setMessage('');
    setError('');
    try {
      const response = await fetch('/api/invite/use', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: input.trim() }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error);
      setMessage(data.message || '\u9080\u8bf7\u7801\u5df2\u7ed1\u5b9a');
      setInput('');
      refreshBalance();
    } catch (err) {
      setError((err instanceof Error && err.message) || '\u7ed1\u5b9a\u5931\u8d25\uff0c\u8bf7\u91cd\u8bd5');
    } finally {
      setPending(false);
    }
  }

  if (!config.inviteEnabled || disabled) {
    return <div className={styles.empty}>{'\u9080\u8bf7\u529f\u80fd\u6682\u672a\u5f00\u542f'}</div>;
  }

  return (
    <div className={styles.page}>
      <div className={styles.heading}><h1><Gift />{'\u9080\u8bf7\u597d\u53cb'}</h1></div>
      <div className={styles.columns}>
        <section className={styles.invitation}>
          <h2><Users size={21} />{'\u6211\u7684\u9080\u8bf7\u7801'}</h2>
          <p>{'\u628a\u9080\u8bf7\u7801\u53d1\u7ed9\u597d\u53cb\uff0c\u597d\u53cb\u5728\u6b64\u9875\u8f93\u5165\u540e\u5373\u53ef\u7ed1\u5b9a\u3002'}</p>
          <div className={styles.code}>
            {loading ? <Loader2 size={22} className="animate-spin" /> : myCode ? (
              <>
                <strong>{myCode}</strong>
                <button onClick={copyCode} className={styles.primary}><Copy size={17} />{'\u590d\u5236'}</button>
              </>
            ) : <span>{'\u6682\u65f6\u65e0\u6cd5\u83b7\u53d6\u9080\u8bf7\u7801'}</span>}
          </div>
          <div className={styles.codeFooter}>
            <span role="status">{copyStatus || '\u6bcf\u4e2a\u9080\u8bf7\u7801\u4ec5\u9650\u4f7f\u7528\u4e00\u6b21'}</span>
            <button disabled={loading} onClick={() => setRefresh((value) => value + 1)}>
              <RefreshCw size={15} />{'\u5237\u65b0'}
            </button>
          </div>
          {config.inviteRewardEnabled ? (
            <div className={styles.rewards}>
              <div>{'\u4f60\u53ef\u83b7\u5f97'}<strong>{formatBalance(config.inviterBonusPoints)}{' \u79ef\u5206'}</strong></div>
              <div>{'\u597d\u53cb\u53ef\u83b7\u5f97'}<strong>{formatBalance(config.inviteeBonusPoints)}{' \u79ef\u5206'}</strong></div>
            </div>
          ) : <p>{'\u5f53\u524d\u4ec5\u7ed1\u5b9a\u9080\u8bf7\u5173\u7cfb\uff0c\u6682\u65e0\u79ef\u5206\u5956\u52b1\u3002'}</p>}
        </section>
        <form className={styles.redeem} onSubmit={submitCode}>
          <h2><Ticket size={21} />{'\u4f7f\u7528\u9080\u8bf7\u7801'}</h2>
          <p>{'\u6536\u5230\u597d\u53cb\u7684\u9080\u8bf7\u7801\uff1f\u5728\u4e0b\u65b9\u8f93\u5165\u5e76\u786e\u8ba4\u7ed1\u5b9a\u3002'}</p>
          <input required aria-label={'\u597d\u53cb\u7684\u9080\u8bf7\u7801'} placeholder={'\u8f93\u5165\u597d\u53cb\u7684\u9080\u8bf7\u7801'} value={input} disabled={pending}
            onChange={(event) => { setInput(event.target.value.toUpperCase()); setError(''); setMessage(''); }} />
          <button disabled={!input.trim() || pending} className={styles.primary}>
            {pending ? <Loader2 size={17} className="animate-spin" /> : <Check size={17} />}{'\u786e\u8ba4\u7ed1\u5b9a'}
          </button>
          {error && <p role="alert">{error}</p>}
          {message && <p role="status">{message}</p>}
        </form>
      </div>
    </div>
  );
}
