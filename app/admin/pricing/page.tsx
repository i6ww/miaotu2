'use client';

import Link from 'next/link';
import { useState, useEffect } from 'react';
import { Coins, Loader2, Save, Image as ImageIcon, Video, MessageSquare } from 'lucide-react';
import { toast } from '@/components/ui/toaster';
import type { SystemConfig } from '@/types';

export default function PricingPage() {
  const [config, setConfig] = useState<SystemConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    loadConfig();
  }, []);

  const loadConfig = async () => {
    try {
      const res = await fetch('/api/admin/settings');
      if (res.ok) {
        const data = await res.json();
        setConfig(data.data);
      }
    } catch (err) {
      console.error('Failed to load config:', err);
    } finally {
      setLoading(false);
    }
  };

  const saveConfig = async () => {
    if (!config) return;
    setSaving(true);

    try {
      const res = await fetch('/api/admin/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pricing: config.pricing }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error);
      }

      toast({ title: '定价配置已保存' });
    } catch (err) {
      toast({ title: '保存失败', description: err instanceof Error ? err.message : '未知错误', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-foreground/30" />
      </div>
    );
  }

  if (!config) {
    return (
      <div className="text-center text-foreground/50 py-12">
        加载配置失败
      </div>
    );
  }

  const updatePricing = (key: keyof typeof config.pricing, value: number) => {
    setConfig({
      ...config,
      pricing: { ...config.pricing, [key]: Math.max(0, value) }
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
            <h1 className="text-2xl sm:text-3xl font-extralight text-foreground">{'\u65e7\u7248\u63a5\u53e3\u5b9a\u4ef7'}</h1>
            <p className="mt-1 text-sm text-foreground/75">{'\u672c\u9875\u4ec5\u9002\u7528\u4e8e\u4ecd\u8bfb\u53d6\u65e7\u7248\u4ef7\u683c\u7684\u63a5\u53e3\u3002\u521b\u4f5c\u9875\u6a21\u578b\u8bf7\u524d\u5f80 '}
              <Link className="text-sky-400 underline" href="/admin/image-channels">{'\u56fe\u50cf\u6e20\u9053'}</Link>{' \u6216 '}
              <Link className="text-sky-400 underline" href="/admin/video-channels">{'\u89c6\u9891\u6e20\u9053'}</Link>{' \u8bbe\u7f6e\u4ef7\u683c\u3002'}
            </p>
        </div>
        <button
          onClick={saveConfig}
          disabled={saving}
          className="flex items-center gap-2 px-3 sm:px-4 py-2 bg-foreground text-background rounded-lg font-medium hover:bg-foreground/90 transition-colors disabled:opacity-50 text-sm sm:text-base"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          <span className="hidden sm:inline">保存</span>
        </button>
      </div>

      {/* 视频生成定价 */}
      <div className="bg-card/60 border border-border/70 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-border/70 flex items-center gap-3">
          <div className="w-8 h-8 bg-sky-500/20 rounded-lg flex items-center justify-center">
            <Video className="w-4 h-4 text-sky-400" />
          </div>
          <h2 className="font-medium text-foreground">视频生成</h2>
        </div>

        <div className="p-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <PricingInput
            label="Sora 10秒视频"
            value={config.pricing.soraVideo10s}
            onChange={(v) => updatePricing('soraVideo10s', v)}
          />
          <PricingInput
            label="Sora 15秒视频"
            value={config.pricing.soraVideo15s}
            onChange={(v) => updatePricing('soraVideo15s', v)}
          />
          <PricingInput
            label="Sora 25秒视频"
            value={config.pricing.soraVideo25s}
            onChange={(v) => updatePricing('soraVideo25s', v)}
          />
        </div>
      </div>

      {/* 图像生成定价 */}
      <div className="bg-card/60 border border-border/70 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-border/70 flex items-center gap-3">
          <div className="w-8 h-8 bg-blue-500/20 rounded-lg flex items-center justify-center">
            <ImageIcon className="w-4 h-4 text-blue-400" />
          </div>
          <h2 className="font-medium text-foreground">图像生成</h2>
        </div>

        <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <PricingInput
            label="Sora 图像"
            value={config.pricing.soraImage}
            onChange={(v) => updatePricing('soraImage', v)}
          />
          <PricingInput
            label="Gemini Nano"
            value={config.pricing.geminiNano}
            onChange={(v) => updatePricing('geminiNano', v)}
          />
          <PricingInput
            label="Gemini Pro"
            value={config.pricing.geminiPro}
            onChange={(v) => updatePricing('geminiPro', v)}
          />
          <PricingInput
            label="Z-Image"
            value={config.pricing.zimageImage}
            onChange={(v) => updatePricing('zimageImage', v)}
          />
          <PricingInput
            label="Gitee 图像"
            value={config.pricing.giteeImage}
            onChange={(v) => updatePricing('giteeImage', v)}
          />
        </div>
      </div>

      {/* 聊天定价 */}
      <div className="bg-card/60 border border-border/70 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-border/70 flex items-center gap-3">
          <div className="w-8 h-8 bg-green-500/20 rounded-lg flex items-center justify-center">
            <MessageSquare className="w-4 h-4 text-green-400" />
          </div>
          <h2 className="font-medium text-foreground">AI 聊天</h2>
        </div>

        <div className="p-4">
          <p className="text-xs text-foreground/40 mb-4">聊天模型的定价在「聊天模型」页面单独配置</p>
        </div>
      </div>
    </div>
  );
}

function PricingInput({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <div className="space-y-2">
      <label className="text-sm text-foreground/50">{label}</label>
      <div className="flex items-center gap-2">
        <Coins className="w-4 h-4 text-yellow-400" />
        <input
          type="number"
          min="0"
          value={value}
          onChange={(e) => onChange(parseInt(e.target.value) || 0)}
          className="flex-1 px-4 py-2.5 bg-card/60 border border-border/70 rounded-lg text-foreground placeholder:text-foreground/30 focus:outline-none focus:border-border"
        />
      </div>
    </div>
  );
}

