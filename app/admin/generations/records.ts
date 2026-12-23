import { IMAGE_MODELS } from '@/lib/model-config';
import { inferImageSizeLabel, aspectRatioOfSize } from '@/lib/image-sizing';
import { IMAGE_QUALITY_OPTIONS, isQualityAwareModelName } from '@/lib/image-quality';

interface GenerationParams {
  model?: string;
  modelId?: string;
  duration?: number | string;
  resolution?: string;
  seconds?: number;
  aspectRatio?: string;
  imageSize?: string;
  size?: string;
  quality?: string;
}

export interface GenerationRecord {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  type: string;
  params?: GenerationParams;
  prompt: string;
  resultUrl: string;
  cost: number;
  status: string;
  errorMessage?: string | null;
  channelId?: string;
  channelName?: string;
  balancePrecharged?: boolean;
  balanceRefunded?: boolean;
  createdAt: number;
  updatedAt?: number;
}

interface FailureCategory {
  key: string;
  label: string;
  count: number;
  topMessages: string[];
}

export interface FailureSummary {
  total: number;
  categories: FailureCategory[];
}

export const TIME_OPTIONS = [
  { value: 'all', label: '\u5168\u90e8\u65f6\u95f4' },
  { value: 'today', label: '\u4eca\u5929' },
  { value: '7d', label: '\u8fd1 7 \u5929' },
  { value: '30d', label: '\u8fd1 30 \u5929' },
  { value: 'custom', label: '\u81ea\u5b9a\u4e49' },
];

// Format generation duration (updatedAt - createdAt) into a compact human label.
export function duration(record: GenerationRecord, now: number) {
  const active = record.status === 'pending' || record.status === 'processing';
  const ms = (active ? now : record.updatedAt || 0) - record.createdAt;
  if (ms <= 0) return active ? '00:00' : '--';
  if (!active && ms < 60000) return (ms / 1000).toFixed(1) + 's';
  const seconds = Math.floor(ms / 1000);
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .slice(seconds >= 3600 ? 0 : 1).map(value => String(value).padStart(2, '0')).join(':');
}

export function beijingDate(ms: number) {
  return new Date(ms + 28800000).toISOString().slice(0, 19).replace('T', ' ');
}

// A failed, precharged generation that was never refunded means the user's
// points were silently taken \u2014 the most important thing for an admin to spot.
export function needsRefundAttention(record: GenerationRecord): boolean {
  return (
    record.status === 'failed' &&
    record.cost > 0 &&
    Boolean(record.balancePrecharged) &&
    !record.balanceRefunded
  );
}

// Human-friendly labels for known channel types; unknown types fall back to
// their raw value so new channel types work with zero code changes.
const CHANNEL_TYPE_LABELS: Record<string, string> = {
  sora: 'Sora',
  'openai-compatible': 'OpenAI \u517c\u5bb9',
  apexerapi: 'ApexerAPI',
  flow2api: 'Flow2API',
  ztyunjuan: 'ZTYunjuan',
  gitee: 'Gitee',
};

export function channelTypeLabel(type: string): string {
  return CHANNEL_TYPE_LABELS[type] || type;
}

export const STATUS_OPTIONS = [
  { value: '', label: '\u5168\u90e8\u72b6\u6001' },
  { value: 'completed', label: '\u5df2\u5b8c\u6210' },
  { value: 'pending', label: '\u7b49\u5f85\u4e2d' },
  { value: 'processing', label: '\u751f\u6210\u4e2d' },
  { value: 'failed', label: '\u751f\u6210\u5931\u8d25' },
  { value: 'cancelled', label: '\u5df2\u53d6\u6d88' },
];

const IMAGE_MODEL_LABELS = new Map(
  IMAGE_MODELS.map((model) => [model.apiModel, model.name])
);

const TYPE_LABELS: Record<string, string> = {
  'sora-video': '\u89c6\u9891',
  'sora-image': 'Sora \u56fe\u50cf',
  'gemini-image': 'Gemini \u56fe\u50cf',
  'zimage-image': 'Z-Image \u56fe\u50cf',
  'gitee-image': 'Gitee \u56fe\u50cf',
};

// Map a quality value to its display label, reusing the same strings the user
// picker shows (`IMAGE_QUALITY_OPTIONS` in lib/image-quality.ts) so admin and
// the user see the same word for the same value.
function qualityLabel(quality: string): string {
  const match = IMAGE_QUALITY_OPTIONS.find((option) => option.value === quality);
  return match?.label ?? quality;
}

// Build the human readable "tier ratio" suffix from recorded params, e.g. "1K 16:9".
// imageSize already holds the normalized tier (1K/2K/4K); for legacy records without it
// we fall back to inferring both tier and ratio from the raw pixel size.
function getResolutionDetail(params?: GenerationParams): string | undefined {
  if (!params) return undefined;
  const parts: string[] = [];
  const tier = params.imageSize || inferImageSizeLabel(params.size);
  const ratio = params.aspectRatio || (params.size ? aspectRatioOfSize(params.size) : undefined);
  if (tier) parts.push(tier);
  if (ratio) parts.push(ratio);
  if (parts.length === 0 && params.size) parts.push(params.size);
  // `params.quality` is only populated by `resolveImageQuality`, which returns
  // `undefined` for models that don't participate in the quality pipeline. So a
  // non-empty value implies the model is quality-aware; the model-name check
  // is belt-and-suspenders against future writes from non-standard paths.
  if (params.quality && isQualityAwareModelName(params.model)) {
    parts.push(qualityLabel(params.quality));
  }
  return parts.length > 0 ? parts.join(' ') : undefined;
}

export function modelName(record: GenerationRecord) {
  const model = record.params?.model || record.params?.modelId;
  return model ? IMAGE_MODEL_LABELS.get(model) || model : TYPE_LABELS[record.type] || record.type;
}

export function parameters(record: GenerationRecord) {
  const p = record.params;
  if (!record.type.endsWith('-video')) return getResolutionDetail(p);
  const seconds = parseFloat(String(p?.duration ?? p?.seconds));
  return [p?.resolution || p?.size, p?.aspectRatio, seconds > 0 ? seconds + 's' : ''].filter(Boolean).join(' ');
}
