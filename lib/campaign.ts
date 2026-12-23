export type Campaign = {
  enabled: boolean;
  text: string;
  shortText: string;
  button: string;
  href: string;
  color: string;
  image: string;
  deadline: number | null;
};

export function defaultCampaign(end?: string): Campaign {
  const deadline = Date.parse(end || '');
  return {
    enabled: true,
    text: '\u79d2\u56feAI \u521b\u4f5c\u5b63 \u00b7 \u4ece\u4e00\u5f20\u56fe\u5230\u4e00\u6bb5\u89c6\u9891\uff0c\u8ba9\u753b\u9762\u52a8\u8d77\u6765',
    shortText: '\u521b\u4f5c\u5b63',
    button: '\u7acb\u5373\u4f53\u9a8c',
    href: '/video',
    color: '#0EA0D3',
    image: '',
    deadline: Number.isFinite(deadline) ? deadline : null,
  };
}

export function validCampaignUrl(value: string) {
  if (!value || /[\s\\\u0000-\u001f"'<>]/.test(value)) return false;
  if (value.startsWith('/')) return !value.startsWith('//');
  try {
    const url = new URL(value);
    return /^https:\/\//i.test(value) && url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function parseCampaign(input: unknown): Campaign {
  const value = input as Record<string, unknown> | null;
  if (!value || typeof value.enabled !== 'boolean') throw new Error('Invalid campaign');
  function field(key: string, max: number) {
    const raw = value?.[key];
    if (typeof raw !== 'string' || raw.length > max) throw new Error('Invalid campaign field: ' + key);
    return raw.trim();
  }
  const text = field('text', 100);
  const shortText = field('shortText', 16);
  const button = field('button', 12);
  const href = field('href', 2048);
  const image = field('image', 2048);
  const color = field('color', 7);
  const deadline = value.deadline;
  if (!text) throw new Error('\u8bf7\u586b\u5199\u6a2a\u5e45\u6587\u6848');
  if (!/^#[\da-f]{6}$/i.test(color)) throw new Error('\u8bf7\u9009\u62e9\u6709\u6548\u7684\u5e95\u8272');
  if ((button && !href) || (href && !validCampaignUrl(href)) || (image && !validCampaignUrl(image))) {
    throw new Error('\u8bf7\u4f7f\u7528\u4ee5 / \u5f00\u5934\u7684\u7ad9\u5185\u8def\u5f84\u6216 HTTPS \u94fe\u63a5');
  }
  if (deadline !== null && (typeof deadline !== 'number' || !Number.isSafeInteger(deadline) ||
      !Number.isFinite(new Date(deadline).getTime()))) {
    throw new Error('\u8bf7\u9009\u62e9\u6709\u6548\u7684\u622a\u6b62\u65f6\u95f4');
  }
  return { enabled: value.enabled, text, shortText, button, href, color, image, deadline };
}

export function remainingSeconds(deadline: number | null, now: number) {
  return deadline === null ? null : Math.max(0, Math.ceil((deadline - now) / 1000));
}

export type CampaignPopup = {
  enabled: boolean;
  image: string;
  title: string;
  text: string;
  button: string;
  href: string;
};

export const defaultPopup: CampaignPopup = {
  enabled: false,
  image: '/landing/tide.webp',
  title: '\u79d2\u56feAI \u521b\u4f5c\u5b63',
  text: '\u4ece\u4e00\u5f20\u56fe\u5f00\u59cb\uff0c\u751f\u6210\u4e00\u6bb5\u89c6\u9891\u3002\n\u6dfb\u52a0\u53c2\u8003\u7d20\u6750\uff0c\u8ba9\u955c\u5934\u66f4\u8d34\u8fd1\u4f60\u7684\u60f3\u6cd5\u3002',
  button: '\u4f53\u9a8c\u89c6\u9891\u521b\u4f5c',
  href: '/video',
};

export function parsePopup(input: unknown, uploading = false): CampaignPopup {
  const value = input as Record<string, unknown> | null;
  if (!value || typeof value.enabled !== 'boolean') throw new Error('Invalid popup');
  function field(key: string, max: number) {
    const raw = value?.[key];
    if (typeof raw !== 'string' || raw.length > max) throw new Error('Invalid popup field: ' + key);
    return raw.trim();
  }
  const image = field('image', 2048);
  const title = field('title', 60);
  const text = field('text', 1000);
  const button = field('button', 24);
  const href = field('href', 2048);
  if (value.enabled && !image && !uploading && !title && !text) {
    throw new Error('\u8bf7\u4e0a\u4f20\u56fe\u7247\u6216\u586b\u5199\u5f39\u7a97\u6587\u6848');
  }
  if ((image && !validCampaignUrl(image)) || (href && !validCampaignUrl(href))) {
    throw new Error('\u8bf7\u4f7f\u7528\u4ee5 / \u5f00\u5934\u7684\u7ad9\u5185\u8def\u5f84\u6216 HTTPS \u94fe\u63a5');
  }
  if (value.enabled && button && !href) throw new Error('\u8bf7\u586b\u5199\u6309\u94ae\u94fe\u63a5\uff0c\u6216\u6e05\u7a7a\u6309\u94ae\u6587\u5b57');
  return { enabled: value.enabled, image, title, text, button, href };
}

export function isAdminPage(pathname: string) {
  return pathname === '/admin' || pathname.startsWith('/admin/');
}
