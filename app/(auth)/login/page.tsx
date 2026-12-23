'use client';

import { useState, useCallback, useEffect, useRef } from 'react';
import { signIn, useSession } from 'next-auth/react';
import { useSearchParams } from 'next/navigation';
import { authLink, studioDestination } from '@/lib/studio-navigation';
import Link from 'next/link';
import Image from 'next/image';
import { Loader2, ArrowRight } from 'lucide-react';
import { Captcha } from '@/components/ui/captcha';
import styles from '../auth.module.css';
import { useSiteConfig } from '@/components/providers/site-config-provider';

export default function LoginPage() {
  const next = studioDestination(useSearchParams().get('next'));
  const { data: session, status } = useSession();
  const siteConfig = useSiteConfig();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [captchaId, setCaptchaId] = useState('');
  const [captchaCode, setCaptchaCode] = useState('');
  const [captchaKey, setCaptchaKey] = useState(0);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [loginSuccess, setLoginSuccess] = useState(false);
  const redirectingRef = useRef(false);

  // 已登录用户自动跳转
  useEffect(() => {
    if ((status === 'authenticated' && session) || loginSuccess) {
      if (redirectingRef.current) return;
      redirectingRef.current = true;
      window.location.replace(next);
    }
  }, [status, session, loginSuccess, next]);

  const handleCaptchaChange = useCallback((id: string, code: string) => {
    setCaptchaId(id);
    setCaptchaCode(code);
  }, []);

  // 如果正在检查登录状态，显示加载中
  if (status === 'loading') {
    return (
      <div className="min-h-[var(--page-height)] flex items-center justify-center">
        <div className="text-foreground/50">加载中...</div>
      </div>
    );
  }

  // 已登录则不渲染登录表单（等待跳转）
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
        setCaptchaKey(k => k + 1);
        setLoading(false);
        return;
      }

      const result = await signIn('credentials', {
        email,
        password,
        redirect: false,
      });

      if (result?.error) {
        setError(result.error);
        setCaptchaKey(k => k + 1);
      } else if (result?.ok) {
        setLoginSuccess(true);
      }
    } catch {
      setError('登录失败，请重试');
      setCaptchaKey(k => k + 1);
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
            <p>{'\u6b22\u8fce\u56de\u6765'}</p>
          </header>

          <form onSubmit={handleSubmit} className="space-y-4">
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
            <div className="space-y-1.5">
              <label className="text-xs text-foreground/70 uppercase tracking-wider">密码</label>
              <input
                type="password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="w-full px-4 py-3 bg-input/70 border border-border/70 rounded-lg text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-border focus:ring-2 focus:ring-ring/30 transition-colors text-sm"
              />
            </div>

            <Captcha key={captchaKey} onCaptchaChange={handleCaptchaChange} />

            {error && (
              <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-lg">
                <p className="text-sm text-red-300">{error}</p>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className={styles.primary}
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  登录中...
                </>
              ) : (
                <>
                  登录
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {siteConfig.registerEnabled && <div className="text-center text-sm">
            <span className="text-foreground/70">还没有账号？</span>{' '}
            <Link href={authLink('/register', next)} className={styles.switchLink}>
              立即注册
            </Link>
          </div>}
        </div>
      </main>

      {/* Footer */}
      <footer className="pb-5 text-center">
        <p className="text-xs text-foreground/50">{siteConfig.copyright.replace(/sanhub/gi, '\u79d2\u56feAI')}</p>
      </footer>
    </div>
  );
}
