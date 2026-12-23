'use client';

import { useState, useCallback, useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter, useSearchParams } from 'next/navigation';
import { authLink, studioDestination } from '@/lib/studio-navigation';
import Link from 'next/link';
import Image from 'next/image';
import { Loader2, ArrowRight, Gift, Mail } from 'lucide-react';
import { Captcha } from '@/components/ui/captcha';
import { rememberInvite } from '@/lib/invite-browser';
import styles from '../auth.module.css';
import { useSiteConfig } from '@/components/providers/site-config-provider';

export default function RegisterPage() {
  const router = useRouter();
  const next = studioDestination(useSearchParams().get('next'));
  const { data: session, status } = useSession();
  const siteConfig = useSiteConfig();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [emailCode, setEmailCode] = useState('');
  const [invite, setInvite] = useState<string>();
  const [invalidInvite, setInvalidInvite] = useState(false);
  const ref = useSearchParams().get('ref');

  useEffect(() => {
    if (!siteConfig.inviteEnabled || status !== 'unauthenticated') return;
    let live = true;
    rememberInvite(ref).then(value => {
      if (!live) return;
      setInvite(current => current ?? value.code);
      setInvalidInvite(value.invalid);
    });
    return () => { live = false; };
  }, [ref, status, siteConfig.inviteEnabled]);
  const [sendingEmailCode, setSendingEmailCode] = useState(false);
  const [emailCodeCooldown, setEmailCodeCooldown] = useState(0);
  const [captchaId, setCaptchaId] = useState('');
  const [captchaCode, setCaptchaCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // defaultBalance now comes from siteConfig
  const defaultBalance = siteConfig.defaultBalance;

  // 已登录用户自动跳转
  useEffect(() => {
    if (status === 'authenticated' && session) {
      router.replace(next);
    } else if (!siteConfig.registerEnabled && status === 'unauthenticated') {
      router.replace(authLink('/login', next));
    }
  }, [status, session, router, next, siteConfig.registerEnabled]);

  useEffect(() => {
    if (emailCodeCooldown <= 0) return;

    const timer = window.setTimeout(() => {
      setEmailCodeCooldown((seconds) => Math.max(0, seconds - 1));
    }, 1000);

    return () => window.clearTimeout(timer);
  }, [emailCodeCooldown]);

  const handleCaptchaChange = useCallback((id: string, code: string) => {
    setCaptchaId(id);
    setCaptchaCode(code);
  }, []);

  const handleSendEmailCode = async () => {
    setError('');

    if (!email) {
      setError('请先输入邮箱');
      return;
    }

    setSendingEmailCode(true);
    try {
      const res = await fetch('/api/auth/email-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw new Error(data.error || '验证码发送失败');
      }

      setEmailCodeCooldown(60);
    } catch (err) {
      setError(err instanceof Error ? err.message : '验证码发送失败');
    } finally {
      setSendingEmailCode(false);
    }
  };

  // 如果正在检查登录状态，显示加载中
  if (status === 'loading' || !siteConfig.registerEnabled) {
    return (
      <div className="min-h-[var(--page-height)] flex items-center justify-center">
        <div className="text-foreground/50">加载中...</div>
      </div>
    );
  }

  // 已登录则不渲染注册表单（等待跳转）
  if (status === 'authenticated') {
    return (
      <div className="min-h-[var(--page-height)] flex items-center justify-center">
        <div className="text-foreground/50">正在跳转...</div>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (password !== confirmPassword) {
      setError('两次密码输入不一致');
      return;
    }

    if (password.length < 6) {
      setError('密码至少需要 6 个字符');
      return;
    }

    if (siteConfig.emailVerificationEnabled && !emailCode) {
      setError('请输入邮箱验证码');
      return;
    }

    // 验证码检查
    if (!captchaCode || captchaCode.length !== 4) {
      setError('请输入4位验证码');
      return;
    }

    setLoading(true);

    try {
      // 先验证验证码
      const captchaRes = await fetch('/api/captcha/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: captchaId, code: captchaCode }),
      });
      
      const captchaData = await captchaRes.json();
      if (!captchaData.success) {
        setError('验证码错误');
        handleCaptchaChange('', '');
        return;
      }

      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password, emailCode, inviteCode: siteConfig.inviteEnabled ? invite : '' }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || '注册失败');
      }

      try { localStorage.removeItem('miaotu.invite'); } catch {}
      router.replace(authLink('/login', next, true));
    } catch (err) {
      setError(err instanceof Error ? err.message : '注册失败，请重试');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[var(--page-height)] flex flex-col relative overflow-hidden text-foreground">
      {/* Main Content */}
      <main className={styles.main}>
        <div className={styles.panel}>
          <header className={styles.heading}>
            <h1>
              <Link className={styles.brand} href="/">
                <Image src="/landing/mark.svg" width={44} height={32} alt="" priority />
                <Image src="/landing/wordmark.svg" width={4344} height={1410} alt={'\u79d2\u56feAI'} priority />
              </Link>
            </h1>
            <p>{'\u521b\u5efa\u8d26\u53f7'}</p>
          </header>

          {/* Bonus hint */}
          <div className={styles.bonus}>
            <Gift className="w-4 h-4" />
            <span className="text-sm text-foreground/70">新用户赠送 <span className="text-foreground font-medium">{defaultBalance}</span> 积分</span>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs text-foreground/70 uppercase tracking-wider">昵称</label>
              <input
                type="text"
                placeholder="您的昵称"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="w-full px-4 py-3 bg-input/70 border border-border/70 rounded-lg text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-border focus:ring-2 focus:ring-ring/30 transition-colors text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-foreground/70 uppercase tracking-wider">邮箱</label>
              <input
                type="email"
                placeholder="your@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full px-4 py-3 bg-input/70 border border-border/70 rounded-lg text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-border focus:ring-2 focus:ring-ring/30 transition-colors text-sm"
              />
            </div>
            {siteConfig.emailVerificationEnabled && (
              <div className="space-y-1.5">
                <label className="text-xs text-foreground/70 uppercase tracking-wider">邮箱验证码</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="6 位验证码"
                    value={emailCode}
                    onChange={(e) => setEmailCode(e.target.value)}
                    required
                    className="min-w-0 flex-1 px-4 py-3 bg-input/70 border border-border/70 rounded-lg text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-border focus:ring-2 focus:ring-ring/30 transition-colors text-sm"
                  />
                  <button
                    type="button"
                    onClick={handleSendEmailCode}
                    disabled={sendingEmailCode || emailCodeCooldown > 0}
                    className={styles.secondary}
                  >
                    {sendingEmailCode ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Mail className="h-4 w-4" />
                    )}
                    <span>{emailCodeCooldown > 0 ? `${emailCodeCooldown}s` : '发送'}</span>
                  </button>
                </div>
              </div>
            )}
            <div className="space-y-1.5">
              <label className="text-xs text-foreground/70 uppercase tracking-wider">密码</label>
              <input
                type="password"
                placeholder="至少 6 个字符"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="w-full px-4 py-3 bg-input/70 border border-border/70 rounded-lg text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-border focus:ring-2 focus:ring-ring/30 transition-colors text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-foreground/70 uppercase tracking-wider">确认密码</label>
              <input
                type="password"
                placeholder="再次输入密码"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                className="w-full px-4 py-3 bg-input/70 border border-border/70 rounded-lg text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-border focus:ring-2 focus:ring-ring/30 transition-colors text-sm"
              />
            </div>

            {siteConfig.inviteEnabled && (
              <div className="space-y-1.5">
                <label htmlFor="referral" className="text-sm text-foreground/80">{'\u9080\u8bf7\u7801\uff08\u9009\u586b\uff09'}</label>
                <input id="referral" value={invite ?? ''} maxLength={8} autoComplete="off"
                  placeholder={'\u8f93\u5165\u597d\u53cb\u7684 8 \u4f4d\u9080\u8bf7\u7801'}
                  onChange={e => { setInvite(e.target.value.trim().toUpperCase()); setInvalidInvite(false); }}
                  className="w-full rounded-lg border border-border/70 bg-input/70 px-4 py-3 text-sm font-medium tracking-wider text-foreground" />
                {invalidInvite && <p role="alert" className="text-sm text-amber-600">{'\u9080\u8bf7\u94fe\u63a5\u65e0\u6548\uff0c\u53ef\u624b\u52a8\u586b\u7801\u6216\u76f4\u63a5\u6ce8\u518c'}</p>}
                {invite && siteConfig.inviteRewardEnabled && siteConfig.inviteeBonusPoints > 0 &&
                  <p className="text-sm text-foreground/80">{'\u6709\u6548\u9080\u8bf7\u7801\u6ce8\u518c\u53ef\u989d\u5916\u83b7\u5f97 '}{siteConfig.inviteeBonusPoints}{' \u79ef\u5206'}</p>}
              </div>
            )}
            <Captcha onCaptchaChange={handleCaptchaChange} />

            {error && (
              <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-lg">
                <p className="text-sm text-red-300">{error}</p>
              </div>
            )}

            <button
              type="submit"
              disabled={loading || (siteConfig.inviteEnabled && invite === undefined)}
              className={styles.primary}
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  注册中...
                </>
              ) : (
                <>
                  创建账号
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          <div className="text-center text-sm">
            <span className="text-foreground/70">已有账号？</span>{' '}
            <Link href={authLink('/login', next)} className={styles.switchLink}>
              立即登录
            </Link>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="pb-5 text-center">
        <p className="text-xs text-foreground/50">{siteConfig.copyright.replace(/sanhub/gi, '\u79d2\u56feAI')}</p>
      </footer>
    </div>
  );
}
