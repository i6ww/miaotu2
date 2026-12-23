'use client';

import { useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { formatBalance } from '@/lib/utils';
import type { SafeUser } from '@/types';
import styles from './account-menu.module.css';

const roles = {
  admin: '\u7ba1\u7406\u5458',
  moderator: '\u7248\u4e3b',
  user: '\u666e\u901a\u7528\u6237',
};

export function SecurityForm({ user, balance }: { user: SafeUser; balance: number }) {
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const newPassword = fields.get('newPassword');
    setMessage('');
    if (newPassword !== fields.get('confirmPassword')) {
      setError('\u4e24\u6b21\u8f93\u5165\u7684\u65b0\u5bc6\u7801\u4e0d\u4e00\u81f4');
      return;
    }
    setError('');
    setSaving(true);
    try {
      const response = await fetch('/api/user/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword: fields.get('currentPassword'), newPassword }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error);
      form.reset();
      setMessage('\u5bc6\u7801\u4fee\u6539\u6210\u529f');
    } catch (err) {
      setError((err instanceof Error && err.message) || '\u4fee\u6539\u5931\u8d25\uff0c\u8bf7\u91cd\u8bd5');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <dl className={styles.details}>
        <dt>{'\u6635\u79f0'}</dt><dd>{user.name || '-'}</dd>
        <dt>{'\u90ae\u7bb1'}</dt><dd>{user.email}</dd>
        <dt>{'\u89d2\u8272'}</dt><dd>{roles[user.role]}</dd>
        <dt>{'\u79ef\u5206\u4f59\u989d'}</dt><dd>{formatBalance(balance)}</dd>
      </dl>
      <form onSubmit={changePassword} onInput={() => { setError(''); setMessage(''); }}>
        <h3>{'\u4fee\u6539\u5bc6\u7801'}</h3>
        <input type="hidden" autoComplete="username" value={user.email} />
        <label>{'\u5f53\u524d\u5bc6\u7801'}
          <input required type="password" name="currentPassword" autoComplete="current-password" />
        </label>
        <label>{'\u65b0\u5bc6\u7801'}
          <input required type="password" name="newPassword" autoComplete="new-password" minLength={6}
            placeholder={'\u81f3\u5c11 6 \u4e2a\u5b57\u7b26'} />
        </label>
        <label>{'\u786e\u8ba4\u65b0\u5bc6\u7801'}
          <input required type="password" name="confirmPassword" autoComplete="new-password" minLength={6} />
        </label>
        <div className={styles.actions}>
          {error && <span role="alert" className="text-rose-300">{error}</span>}
          {message && <span role="status" className="text-emerald-300">{message}</span>}
          <button disabled={saving} className={styles.primary}>
            {saving && <Loader2 size={16} className="animate-spin" />}{'\u4fdd\u5b58\u5bc6\u7801'}
          </button>
        </div>
      </form>
    </>
  );
}
