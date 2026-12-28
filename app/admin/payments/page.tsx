'use client';

import { useEffect, useState } from 'react';
import type { ComponentType, ReactNode } from 'react';
import { CreditCard, Loader2, Save, Shield } from 'lucide-react';
import type { AlipayConfig, PaymentConfig, SystemConfig } from '@/types';
import { toast } from '@/components/ui/toaster';

function Card({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: ComponentType<{ className?: string }>;
  children: ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-border/70 bg-card/60">
      <div className="flex items-center gap-3 border-b border-border/70 p-4">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-card/80">
          <Icon className="h-4 w-4 text-foreground/70" />
        </div>
        <h2 className="font-medium text-foreground">{title}</h2>
      </div>
      <div className="space-y-4 p-4">{children}</div>
    </div>
  );
}

function Switch({
  label,
  checked,
  onClick,
}: {
  label: string;
  checked: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-label={label}
      aria-checked={checked}
      onClick={onClick}
      className={`relative h-6 w-12 rounded-full transition-colors ${
        checked ? 'bg-emerald-500' : 'bg-card/80'
      }`}
    >
      <span
        className={`absolute top-1 h-4 w-4 rounded-full bg-foreground transition-transform ${
          checked ? 'left-7' : 'left-1'
        }`}
      />
    </button>
  );
}

const fieldClass = 'block w-full rounded-lg border border-border/70 bg-card/60 px-4 py-3 font-mono text-sm text-foreground focus:border-sky-500 focus:outline-none';

function prettyJson(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

export default function AdminPaymentsPage() {
  const [alipay, setAlipay] = useState<(AlipayConfig & { hasPrivateKey: boolean; warning: string; unavailable: boolean }) | null>(null);
  const [payment, setPayment] = useState<PaymentConfig | null>(null);
  const [methodsJson, setMethodsJson] = useState('');
  const [amountOptionsJson, setAmountOptionsJson] = useState('');
  const [amountDiscountsJson, setAmountDiscountsJson] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void loadConfig();
  }, []);

  async function loadConfig() {
    try {
      const res = await fetch('/api/admin/settings', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '加载支付配置失败');

      const config = data.data as SystemConfig;
      setAlipay(data.alipay);
      setPayment(config.payment);
      setMethodsJson(prettyJson(config.payment.methods));
      setAmountOptionsJson(prettyJson(config.payment.amountOptions));
      setAmountDiscountsJson(prettyJson(config.payment.amountDiscounts));
    } catch (error) {
      toast({
        title: '加载失败',
        description: error instanceof Error ? error.message : '未知错误',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }

  async function saveConfig() {
    if (!payment) return;

    setSaving(true);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          alipay: alipay?.unavailable ? undefined : alipay,
          payment: {
            enabled: payment.enabled,
            serverBaseUrl: payment.serverBaseUrl,
            callbackUrl: payment.callbackUrl,
            pointsPerCny: payment.pointsPerCny,
            methodsJson,
            amountOptionsJson,
            amountDiscountsJson,
            easyPay: payment.easyPay,
            zPay: payment.zPay,
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || '保存支付配置失败');

      const nextPayment = (data.data as SystemConfig).payment;
      setAlipay(data.alipay);
      setPayment(nextPayment);
      setMethodsJson(prettyJson(nextPayment.methods));
      setAmountOptionsJson(prettyJson(nextPayment.amountOptions));
      setAmountDiscountsJson(prettyJson(nextPayment.amountDiscounts));
      toast({ title: '支付配置已保存' });
    } catch (error) {
      toast({
        title: '保存失败',
        description: error instanceof Error ? error.message : '未知错误',
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  }

  function patch(updater: (prev: PaymentConfig) => PaymentConfig) {
    setPayment((prev) => (prev ? updater(prev) : prev));
  }

  function setEasyPayQr(enabled: boolean) {
    try {
      const methods = JSON.parse(methodsJson);
      if (!Array.isArray(methods)) throw new Error();
      setMethodsJson(prettyJson(methods.map((method) =>
        method?.provider === 'zpay' ? method : { ...method, qrCode: enabled }
      )));
    } catch {
      toast({ title: '充值方式配置格式错误', description: '请先修正充值方式 JSON，再启用 API 二维码。', variant: 'destructive' });
    }
  }

  function easyPayQrEnabled() {
    try {
      const methods = JSON.parse(methodsJson);
      return Array.isArray(methods) && methods.some((method) => method?.provider !== 'zpay' && method?.qrCode === true);
    } catch {
      return false;
    }
  }

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-foreground/30" />
      </div>
    );
  }

  if (!payment || !alipay) {
    return <div className="py-12 text-center text-foreground/50">加载支付配置失败</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extralight text-foreground sm:text-3xl">支付设置</h1>
          <p className="mt-1 text-sm text-foreground/50">{'\u6613\u652f\u4ed8\u548c\u652f\u4ed8\u5b9d\u5b98\u65b9\u53ef\u540c\u65f6\u542f\u7528\u3002\u5168\u90e8\u5173\u95ed\u540e\uff0c\u7528\u6237\u4ecd\u53ef\u4f7f\u7528\u5151\u6362\u7801\u3002'}</p>
        </div>
        <button
          type="button"
          onClick={saveConfig}
          disabled={saving}
          className="flex items-center gap-2 rounded-lg bg-foreground px-4 py-2 text-background disabled:opacity-50"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          保存支付设置
        </button>
      </div>

      <Card icon={Shield} title="通用设置">
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-2 lg:col-span-2">
            <label className="text-sm text-foreground/50">服务器地址</label>
            <input
              value={payment.serverBaseUrl}
              onChange={(event) =>
                patch((prev) => ({ ...prev, serverBaseUrl: event.target.value }))
              }
              placeholder="https://example.com"
              className="w-full rounded-lg border border-border/70 bg-card/60 px-4 py-3 text-foreground placeholder:text-muted-foreground/60 focus:outline-none"
            />
            <p className="text-xs text-foreground/35">该地址用于生成支付回调地址和付款完成后的跳转地址。</p>
          </div>

          <div className="space-y-2">
            <label className="text-sm text-foreground/50">最低充值金额</label>
            <input
              type="number"
              min="1"
              value={payment.easyPay.minAmountCny}
              onChange={(event) =>
                patch((prev) => ({
                  ...prev,
                  easyPay: {
                    ...prev.easyPay,
                    minAmountCny: Math.max(1, Number(event.target.value) || 1),
                  },
                }))
              }
              className="w-full rounded-lg border border-border/70 bg-card/60 px-4 py-3 text-foreground focus:outline-none"
            />
          </div>

          <div className="space-y-2">
            <label className="text-sm text-foreground/50">积分兑换比例</label>
            <input
              type="number"
              min="1"
              value={payment.pointsPerCny}
              onChange={(event) =>
                patch((prev) => ({
                  ...prev,
                  pointsPerCny: Math.max(1, Number(event.target.value) || 1),
                }))
              }
              className="w-full rounded-lg border border-border/70 bg-card/60 px-4 py-3 text-foreground focus:outline-none"
            />
            <p className="text-xs text-foreground/35">当前为 1 元人民币 = {payment.pointsPerCny} 积分。</p>
          </div>

          <div className="space-y-2">
            <label className="text-sm text-foreground/50">充值额度选项</label>
            <textarea
              value={amountOptionsJson}
              onChange={(event) => setAmountOptionsJson(event.target.value)}
              rows={7}
              className="w-full rounded-lg border border-border/70 bg-card/60 px-4 py-3 font-mono text-sm text-foreground focus:outline-none"
            />
          </div>

          <div className="space-y-2 lg:col-span-2">
            <label className="text-sm text-foreground/50">充值金额折扣配置</label>
            <textarea
              value={amountDiscountsJson}
              onChange={(event) => setAmountDiscountsJson(event.target.value)}
              rows={5}
              className="w-full rounded-lg border border-border/70 bg-card/60 px-4 py-3 font-mono text-sm text-foreground focus:outline-none"
            />
            <p className="text-xs text-foreground/35">键为充值金额，值为折扣率，例如 0.92 表示 9.2 折。</p>
          </div>
        </div>
      </Card>

      <Card icon={CreditCard} title="易支付设置">
        <div className="flex items-center justify-between rounded-xl border border-border/70 bg-card/50 p-4">
          <div>
            <p className="text-sm text-foreground">{'\u542f\u7528\u6613\u652f\u4ed8'}</p>
            <p className="mt-1 text-xs text-foreground/30">{'\u4f7f\u7528\u4e0b\u65b9\u914d\u7f6e\u7684\u652f\u4ed8\u65b9\u5f0f\u548c\u56de\u8c03\u5730\u5740\u3002'}</p>
          </div>
          <Switch
            label={'\u542f\u7528\u6613\u652f\u4ed8'}
            checked={payment.enabled}
            onClick={() => patch((prev) => ({ ...prev, enabled: !prev.enabled }))}
          />
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-2">
            <label className="text-sm text-foreground/50">支付地址</label>
            <input
              value={payment.easyPay.baseUrl}
              onChange={(event) =>
                patch((prev) => ({
                  ...prev,
                  easyPay: { ...prev.easyPay, baseUrl: event.target.value },
                }))
              }
              placeholder="https://ezfpy.cn"
              className="w-full rounded-lg border border-border/70 bg-card/60 px-4 py-3 text-foreground placeholder:text-muted-foreground/60 focus:outline-none"
            />
          </div>

          <div className="space-y-2">
            <label className="text-sm text-foreground/50">商户 ID</label>
            <input
              value={payment.easyPay.merchantId}
              onChange={(event) =>
                patch((prev) => ({
                  ...prev,
                  easyPay: { ...prev.easyPay, merchantId: event.target.value },
                }))
              }
              placeholder="2998"
              className="w-full rounded-lg border border-border/70 bg-card/60 px-4 py-3 text-foreground placeholder:text-muted-foreground/60 focus:outline-none"
            />
          </div>

          <div className="space-y-2">
            <label className="text-sm text-foreground/50">API 密钥</label>
            <input
              type="password"
              value={payment.easyPay.apiKey}
              onChange={(event) =>
                patch((prev) => ({
                  ...prev,
                  easyPay: { ...prev.easyPay, apiKey: event.target.value },
                }))
              }
              placeholder={('hasApiKey' in payment.easyPay && payment.easyPay.hasApiKey) ? '\u5df2\u4fdd\u5b58\uff0c\u7559\u7a7a\u4fdd\u7559' : '\u8bf7\u8f93\u5165 API \u5bc6\u94a5'}
              className="w-full rounded-lg border border-border/70 bg-card/60 px-4 py-3 text-foreground placeholder:text-muted-foreground/60 focus:outline-none"
            />
          </div>

          <div className="space-y-2 lg:col-span-2">
            <label className="text-sm text-foreground/50">回调地址</label>
            <input
              value={payment.callbackUrl}
              onChange={(event) =>
                patch((prev) => ({ ...prev, callbackUrl: event.target.value }))
              }
              placeholder="留空自动使用 /api/payments/notify/easypay"
              className="w-full rounded-lg border border-border/70 bg-card/60 px-4 py-3 text-foreground placeholder:text-muted-foreground/60 focus:outline-none"
            />
            <p className="text-xs text-foreground/35">留空时默认使用服务器地址自动拼接回调地址。</p>
          </div>
          <div className="flex items-center justify-between rounded-xl border border-border/70 bg-card/50 p-4 lg:col-span-2">
            <div>
              <p className="text-sm text-foreground">启用 API 二维码支付</p>
              <p className="mt-1 text-xs text-foreground/45">使用 mapi.php 返回二维码或支付链接，关闭时继续使用跳转支付。</p>
            </div>
            <Switch label="启用易支付 API 二维码" checked={easyPayQrEnabled()} onClick={() => setEasyPayQr(!easyPayQrEnabled())} />
          </div>
          <div className="space-y-2 lg:col-span-2">
            <label className="text-sm text-foreground/50">充值方式设置</label>
            <textarea
              value={methodsJson}
              onChange={(event) => setMethodsJson(event.target.value)}
              rows={5}
              className="w-full rounded-lg border border-border/70 bg-card/60 px-4 py-3 font-mono text-sm text-foreground focus:outline-none"
            />
            <p className="text-xs text-foreground/35">列表顺序就是前台默认支付方式的优先顺序，用户仍可手动切换。</p>
          </div>
        </div>
      </Card>

      <Card icon={CreditCard} title="ZPAY">
        <div className="flex items-center justify-between rounded-xl border border-border/70 bg-card/50 p-4">
          <div>
            <p className="text-sm text-foreground">启用 ZPAY</p>
            <p className="mt-1 text-xs text-foreground/45">独立于现有易支付配置，可与易支付同时使用。</p>
          </div>
          <Switch
            label="启用 ZPAY"
            checked={payment.zPay.enabled}
            onClick={() => patch((prev) => ({ ...prev, zPay: { ...prev.zPay, enabled: !prev.zPay.enabled } }))}
          />
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          <label className="space-y-2 text-sm text-foreground/75">
            <span>支付地址</span>
            <input className={fieldClass} value={payment.zPay.baseUrl}
              onChange={(event) => patch((prev) => ({ ...prev, zPay: { ...prev.zPay, baseUrl: event.target.value } }))}
              placeholder="https://zpayz.cn" />
          </label>
          <label className="space-y-2 text-sm text-foreground/75">
            <span>商户 ID</span>
            <input className={fieldClass} value={payment.zPay.merchantId}
              onChange={(event) => patch((prev) => ({ ...prev, zPay: { ...prev.zPay, merchantId: event.target.value } }))}
              placeholder="商户 ID" />
          </label>
          <label className="space-y-2 text-sm text-foreground/75">
            <span>API 密钥</span>
            <input className={fieldClass} type="password" value={payment.zPay.apiKey}
              onChange={(event) => patch((prev) => ({ ...prev, zPay: { ...prev.zPay, apiKey: event.target.value } }))}
              placeholder="API 密钥" />
          </label>
          <label className="space-y-2 text-sm text-foreground/75">
            <span>最低充值金额</span>
            <input className={fieldClass} type="number" min="1" value={payment.zPay.minAmountCny}
              onChange={(event) => patch((prev) => ({ ...prev, zPay: { ...prev.zPay, minAmountCny: Math.max(1, Number(event.target.value) || 1) } }))} />
          </label>
        </div>
      </Card>

      <Card icon={CreditCard} title={'\u652f\u4ed8\u5b9d\u5b98\u65b9'}>
        {alipay.warning && <p role="alert" className="text-sm text-amber-400">{alipay.warning}</p>}
        <fieldset disabled={Boolean(alipay.warning)} className="min-w-0 space-y-4 disabled:opacity-60">
          <div className="flex items-center justify-between gap-4 rounded-xl border border-sky-500/25 bg-sky-500/10 p-4">
            <div>
              <p className="font-medium text-foreground">{'\u542f\u7528\u652f\u4ed8\u5b9d\u5b98\u65b9'}</p>
              <p className="mt-1 text-xs text-foreground/65">{'\u4f7f\u7528\u7535\u8111\u7f51\u7ad9\u652f\u4ed8\u548c RSA2 \u516c\u94a5\u6a21\u5f0f\uff0c\u9700\u586b\u5199\u53ef\u516c\u5f00\u8bbf\u95ee\u7684 HTTPS \u670d\u52a1\u5668\u5730\u5740\u3002'}</p>
            </div>
            <Switch label={'\u542f\u7528\u652f\u4ed8\u5b9d\u5b98\u65b9'} checked={alipay.enabled}
              onClick={() => setAlipay({ ...alipay, enabled: !alipay.enabled })} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <label className="space-y-2 text-sm text-foreground/75">
              <span>{'\u5e94\u7528 AppID'}</span>
              <input className={fieldClass} value={alipay.appId} inputMode="numeric"
                onChange={(event) => setAlipay({ ...alipay, appId: event.target.value })} />
            </label>
            <label className="space-y-2 text-sm text-foreground/75">
              <span>{'\u6536\u6b3e\u5546\u6237 PID'}</span>
              <input className={fieldClass} value={alipay.sellerId} inputMode="numeric"
                onChange={(event) => setAlipay({ ...alipay, sellerId: event.target.value })} />
            </label>
            <label className="space-y-2 text-sm text-foreground/75">
              <span>{'\u5e94\u7528\u79c1\u94a5'}{alipay.hasPrivateKey && '\uff08\u5df2\u4fdd\u5b58\uff0c\u7559\u7a7a\u4fdd\u7559\uff09'}</span>
              <textarea className={fieldClass} value={alipay.privateKey} rows={5}
                autoComplete="off" spellCheck={false} placeholder="PKCS8 / PEM"
                onChange={(event) => setAlipay({ ...alipay, privateKey: event.target.value })} />
            </label>
            <label className="space-y-2 text-sm text-foreground/75">
              <span>{'\u652f\u4ed8\u5b9d\u516c\u94a5'}</span>
              <textarea className={fieldClass} value={alipay.alipayPublicKey} rows={5}
                spellCheck={false} placeholder={'\u8bf7\u586b\u5199\u652f\u4ed8\u5b9d\u516c\u94a5\uff0c\u52ff\u586b\u5e94\u7528\u516c\u94a5'}
                onChange={(event) => setAlipay({ ...alipay, alipayPublicKey: event.target.value })} />
            </label>
          </div>
          <label className="flex items-center gap-2 text-sm text-foreground/80">
            <input type="checkbox" checked={alipay.mobileWeb}
              onChange={(event) => setAlipay({ ...alipay, mobileWeb: event.target.checked })} />
            {'\u79fb\u52a8\u7aef\u4f7f\u7528\u624b\u673a\u7f51\u7ad9\u652f\u4ed8\uff08\u5f00\u901a\u8be5\u4ea7\u54c1\u540e\u52fe\u9009\uff09'}
          </label>
          <div className="grid gap-3 rounded-xl border border-border/70 bg-card/50 p-4 sm:grid-cols-2">
            <label className="flex items-center gap-2 text-sm text-foreground/80">
              <input type="checkbox" checked={alipay.desktopWeb !== false}
                onChange={(event) => setAlipay({ ...alipay, desktopWeb: event.target.checked })} />
              电脑网站支付
            </label>
            <label className="flex items-center gap-2 text-sm text-foreground/80">
              <input type="checkbox" checked={alipay.precreate === true}
                onChange={(event) => setAlipay({ ...alipay, precreate: event.target.checked })} />
              当面付二维码
            </label>
            <label className="flex items-center gap-2 text-sm text-foreground/80">
              <input type="radio" name="alipay-priority" checked={alipay.priority !== 'qr'}
                onChange={() => setAlipay({ ...alipay, priority: 'web' })} />
              优先网站支付
            </label>
            <label className="flex items-center gap-2 text-sm text-foreground/80">
              <input type="radio" name="alipay-priority" checked={alipay.priority === 'qr'}
                onChange={() => setAlipay({ ...alipay, priority: 'qr' })} />
              优先二维码支付
            </label>
          </div>
          <div className="break-all rounded-lg bg-card/60 p-3 text-sm text-foreground/70">
            {'\u5f02\u6b65\u901a\u77e5\u5730\u5740 '}
            <code>{payment.serverBaseUrl.trim().replace(/\/+$/, '')}/api/payments/notify/alipay</code>
          </div>
        </fieldset>
      </Card>
    </div>
  );
}
