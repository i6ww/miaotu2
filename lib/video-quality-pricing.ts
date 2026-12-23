import type { VideoDuration, VideoModelFeatures, VideoQualityPrice } from '@/types';

export function durationSeconds(value: string) {
  const match = /^([1-9]\d*)s?$/i.exec(value);
  const seconds = match ? Number(match[1]) : 0;
  return Number.isSafeInteger(seconds) ? seconds : 0;
}

function credits(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function has(obj: object, key: string) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

export function qualityCost(duration: VideoDuration, rule?: VideoQualityPrice) {
  if (rule?.overrides && has(rule.overrides, duration.value)) {
    return rule.overrides[duration.value];
  }
  const seconds = durationSeconds(duration.value);
  if (seconds && rule?.perSecond !== undefined) return rule.perSecond * seconds;
  return duration.cost;
}

export function videoQuote(
  model: { features: VideoModelFeatures; durations: VideoDuration[] },
  quality: string | undefined,
  duration: string | undefined
) {
  const option = model.durations.find(row => row.value === duration);
  if (!option) return undefined;
  const prices = model.features.vividai?.pricing;
  const rule = prices && quality && has(prices, quality) ? prices[quality] : undefined;
  const cost = qualityCost(option, rule);
  return Number.isFinite(cost) && cost >= 0 ? cost : undefined;
}

function isMap(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

// Only administrator-entered prices are persisted. Empty cells inherit the duration price.
export function pricingIssue(features: VideoModelFeatures | undefined, durations: VideoDuration[] | undefined) {
  const spec = features?.vividai;
  if (!spec || spec.pricing === undefined) return '';
  const invalid = '\u5206\u8fa8\u7387\u4ef7\u683c\u5fc5\u987b\u662f\u975e\u8d1f\u6574\u6570\u79ef\u5206';
  if (!isMap(spec.pricing) || !Array.isArray(spec.qualities) || !Array.isArray(durations) || !durations.length) {
    return '\u5206\u8fa8\u7387\u6216\u65f6\u957f\u914d\u7f6e\u4e0d\u5b8c\u6574';
  }
  const keys = new Set<string>();
  for (const row of durations) {
    if (!row || typeof row.value !== 'string' || !row.value || keys.has(row.value)) return '\u65f6\u957f\u4e0d\u80fd\u4e3a\u7a7a\u6216\u91cd\u590d';
    if (!credits(row.cost)) return invalid;
    keys.add(row.value);
  }
  for (const [quality, rule] of Object.entries(spec.pricing)) {
    if (!spec.qualities.includes(quality) || !isMap(rule)) return '\u8bf7\u68c0\u67e5\u6a21\u578b\u652f\u6301\u7684\u5206\u8fa8\u7387';
    if (rule.perSecond !== undefined && !credits(rule.perSecond)) return invalid;
    if (rule.overrides !== undefined) {
      if (!isMap(rule.overrides)) return invalid;
      for (const [key, cost] of Object.entries(rule.overrides)) {
        if (!keys.has(key) || !credits(cost)) return invalid;
      }
    }
    if (durations.some(row => !credits(qualityCost(row, rule)))) return invalid;
  }
  return '';
}

export function retainPricing(
  pricing: Record<string, VideoQualityPrice> | undefined,
  qualities: string[],
  durations: VideoDuration[]
) {
  if (!pricing) return undefined;
  const keys = new Set(durations.map(row => row.value));
  const rules: [string, VideoQualityPrice][] = [];
  for (const [quality, rule] of Object.entries(pricing)) {
    if (!qualities.includes(quality)) continue;
    const overrides = Object.fromEntries(Object.entries(rule.overrides ?? {}).filter(([key]) => keys.has(key)));
    if (rule.perSecond !== undefined || Object.keys(overrides).length) {
      rules.push([quality, { perSecond: rule.perSecond, overrides }]);
    }
  }
  return rules.length ? Object.fromEntries(rules) : undefined;
}
