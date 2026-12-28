import { emptyAlipay, hasPaymentKey } from '@/lib/alipay-settings';
import { validateAlipay } from '@/lib/alipay';
import type { AlipayConfig } from '@/types';
import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getSystemConfig, readAlipay, updateSystemConfig } from '@/lib/db';
import { isChatPageEnabled, setChatPageEnabled } from '@/lib/chat-page-setting';
import { syncUnusedInviteCodeBonuses } from '@/lib/db-codes';
import { invitePolicy } from '@/lib/invite-policy';
import type { EmailVerificationConfig, GenerationQueueConfig, ImageBucketConfig, ImageStorageConfig, PaymentConfig, PaymentMethodConfig } from '@/types';

function normalizeBucketProvider(value: unknown): ImageBucketConfig['provider'] {
  if (value === 's3-compatible') return 's3-compatible';
  if (value === 'lsky-v2') return 'lsky-v2';
  return 'picui';
}

function normalizePositiveInt(value: unknown, fallback: number): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(1, Math.floor(parsed));
}

function normalizeNonNegativeInt(value: unknown, fallback: number): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(0, Math.floor(parsed));
}

function normalizeBucket(
  value: unknown,
  index: number
): ImageBucketConfig | null {
  if (!value || typeof value !== 'object') return null;

  const bucket = value as Record<string, unknown>;
  const nextBucket: ImageBucketConfig = {
    id:
      typeof bucket.id === 'string' && bucket.id.trim()
        ? bucket.id.trim()
        : `bucket-${index + 1}`,
    name:
      typeof bucket.name === 'string' && bucket.name.trim()
        ? bucket.name.trim()
        : `Bucket ${index + 1}`,
    provider: normalizeBucketProvider(bucket.provider),
    baseUrl: typeof bucket.baseUrl === 'string' ? bucket.baseUrl.trim() : '',
    apiKey: typeof bucket.apiKey === 'string' ? bucket.apiKey.trim() : '',
    secretKey:
      typeof bucket.secretKey === 'string' ? bucket.secretKey.trim() : undefined,
    bucketName:
      typeof bucket.bucketName === 'string' ? bucket.bucketName.trim() : undefined,
    storageId:
      typeof bucket.storageId === 'string' ? bucket.storageId.trim() : undefined,
    region:
      typeof bucket.region === 'string' ? bucket.region.trim() : undefined,
    publicBaseUrl:
      typeof bucket.publicBaseUrl === 'string'
        ? bucket.publicBaseUrl.trim()
        : undefined,
    pathPrefix:
      typeof bucket.pathPrefix === 'string' ? bucket.pathPrefix.trim() : undefined,
    forcePathStyle: bucket.forcePathStyle !== false,
    enabled: bucket.enabled !== false,
  };

  const isBlankBucket =
    !nextBucket.baseUrl &&
    !nextBucket.apiKey &&
    !nextBucket.secretKey &&
    !nextBucket.bucketName &&
    !nextBucket.storageId &&
    !nextBucket.publicBaseUrl &&
    !nextBucket.pathPrefix;

  return isBlankBucket ? null : nextBucket;
}

function normalizeImageStorage(
  value: unknown,
  current: ImageStorageConfig
): ImageStorageConfig {
  if (!value || typeof value !== 'object') {
    return current;
  }

  const raw = value as Record<string, unknown>;
  const buckets = Array.isArray(raw.buckets)
    ? raw.buckets
        .map((bucket, index) => normalizeBucket(bucket, index))
        .filter((bucket): bucket is ImageBucketConfig => Boolean(bucket))
    : current.buckets;

  for (const bucket of buckets) {
    if (!bucket.enabled) continue;

    if (bucket.provider === 'picui') {
      if (!bucket.baseUrl || !bucket.apiKey) {
        throw new Error(`桶 ${bucket.name} 缺少 PicUI 地址或 API Key`);
      }
      continue;
    }

    if (bucket.provider === 'lsky-v2') {
      if (!bucket.baseUrl || !bucket.apiKey || !bucket.storageId) {
        throw new Error(`Bucket ${bucket.name} is missing Lsky v2 URL, API Key, or Storage ID`);
      }
      continue;
    }

    if (!bucket.baseUrl || !bucket.apiKey || !bucket.secretKey || !bucket.bucketName) {
      throw new Error(`桶 ${bucket.name} 缺少 S3 兼容存储的必要配置`);
    }
  }

  const enabledBucketIds = new Set(
    buckets.filter((bucket) => bucket.enabled).map((bucket) => bucket.id)
  );
  let defaultBucketId =
    typeof raw.defaultBucketId === 'string' ? raw.defaultBucketId.trim() : '';

  if (defaultBucketId && !enabledBucketIds.has(defaultBucketId)) {
    throw new Error('默认桶必须指向启用中的桶');
  }

  if (!defaultBucketId) {
    defaultBucketId = buckets.find((bucket) => bucket.enabled)?.id || '';
  }

  return {
    defaultBucketId,
    buckets,
  };
}

function normalizeString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value.trim() : fallback;
}

function normalizeEmailVerification(
  value: unknown,
  current: EmailVerificationConfig
): EmailVerificationConfig {
  if (!value || typeof value !== 'object') {
    return current;
  }

  const raw = value as Record<string, unknown>;
  const rawSmtp =
    raw.smtp && typeof raw.smtp === 'object'
      ? (raw.smtp as Record<string, unknown>)
      : {};

  return {
    enabled:
      typeof raw.enabled === 'boolean' ? raw.enabled : current.enabled,
    domainWhitelistEnabled:
      typeof raw.domainWhitelistEnabled === 'boolean'
        ? raw.domainWhitelistEnabled
        : current.domainWhitelistEnabled,
    allowedDomains: normalizeString(raw.allowedDomains, current.allowedDomains),
    aliasRestrictionEnabled:
      typeof raw.aliasRestrictionEnabled === 'boolean'
        ? raw.aliasRestrictionEnabled
        : current.aliasRestrictionEnabled,
    codeExpiresMinutes: normalizePositiveInt(
      raw.codeExpiresMinutes,
      current.codeExpiresMinutes
    ),
    smtp: {
      host: normalizeString(rawSmtp.host, current.smtp.host),
      port: normalizePositiveInt(rawSmtp.port, current.smtp.port),
      username: normalizeString(rawSmtp.username, current.smtp.username),
      password:
        typeof rawSmtp.password === 'string'
          ? rawSmtp.password
          : current.smtp.password,
      fromEmail: normalizeString(rawSmtp.fromEmail, current.smtp.fromEmail),
      secure:
        typeof rawSmtp.secure === 'boolean'
          ? rawSmtp.secure
          : current.smtp.secure,
      authLogin:
        typeof rawSmtp.authLogin === 'boolean'
          ? rawSmtp.authLogin
          : current.smtp.authLogin,
    },
  };
}

function parseJsonConfig<T>(value: unknown, fallback: T): T {
  if (typeof value !== 'string') return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    throw new Error('JSON 配置格式不正确');
  }
}

function normalizePaymentConfig(
  value: unknown,
  current: PaymentConfig
): PaymentConfig {
  if (!value || typeof value !== 'object') {
    return current;
  }

  const raw = value as Record<string, unknown>;
  const rawEasyPay =
    raw.easyPay && typeof raw.easyPay === 'object'
      ? (raw.easyPay as Record<string, unknown>)
      : {};
  const rawZPay =
    raw.zPay && typeof raw.zPay === 'object'
      ? (raw.zPay as Record<string, unknown>)
      : {};

  const methods = Array.isArray(raw.methods)
    ? raw.methods
    : parseJsonConfig<PaymentMethodConfig[] | null>(raw.methodsJson, null);
  const amountOptions = Array.isArray(raw.amountOptions)
    ? raw.amountOptions
    : parseJsonConfig<number[] | null>(raw.amountOptionsJson, null);
  const amountDiscounts =
    raw.amountDiscounts && typeof raw.amountDiscounts === 'object'
      ? (raw.amountDiscounts as Record<string, number>)
      : parseJsonConfig<Record<string, number> | null>(
          raw.amountDiscountsJson,
          null
        );

  return {
    enabled:
      typeof raw.enabled === 'boolean' ? raw.enabled : current.enabled,
    serverBaseUrl: normalizeString(raw.serverBaseUrl, current.serverBaseUrl),
    callbackUrl: normalizeString(raw.callbackUrl, current.callbackUrl),
    pointsPerCny: normalizePositiveInt(
      raw.pointsPerCny,
      current.pointsPerCny
    ),
    methods: (methods || current.methods)
      .map((method) => ({
        color: normalizeString(method?.color, 'rgba(var(--semi-blue-5), 1)'),
        name: normalizeString(method?.name, ''),
        type: normalizeString(method?.type, ''),
        provider: method?.provider === 'zpay' ? ('zpay' as const) : ('easypay' as const),
        qrCode: method?.qrCode === true,
      }))
      .filter((method) => method.name && method.type),
    amountOptions: (amountOptions || current.amountOptions)
      .map((amount) => Number(amount))
      .filter((amount) => Number.isFinite(amount) && amount > 0),
    amountDiscounts: amountDiscounts || current.amountDiscounts,
    easyPay: {
      baseUrl: normalizeString(rawEasyPay.baseUrl, current.easyPay.baseUrl),
      merchantId: normalizeString(
        rawEasyPay.merchantId,
        current.easyPay.merchantId
      ),
      apiKey: normalizeString(rawEasyPay.apiKey) || current.easyPay.apiKey,
      minAmountCny: normalizePositiveInt(
        rawEasyPay.minAmountCny,
        current.easyPay.minAmountCny
      ),
    },
    zPay: {
      enabled: typeof rawZPay.enabled === 'boolean' ? rawZPay.enabled : current.zPay.enabled,
      baseUrl: normalizeString(rawZPay.baseUrl, current.zPay.baseUrl),
      merchantId: normalizeString(rawZPay.merchantId, current.zPay.merchantId),
      apiKey: normalizeString(rawZPay.apiKey) || current.zPay.apiKey,
      minAmountCny: normalizePositiveInt(rawZPay.minAmountCny, current.zPay.minAmountCny),
    },
  };
}

function normalizeGenerationQueueConfig(
  value: unknown,
  current: GenerationQueueConfig
): GenerationQueueConfig {
  if (!value || typeof value !== 'object') {
    return current;
  }

  const raw = value as Record<string, unknown>;
  return {
    enabled:
      typeof raw.enabled === 'boolean' ? raw.enabled : current.enabled,
    imageConcurrency: normalizePositiveInt(
      raw.imageConcurrency,
      current.imageConcurrency
    ),
    channelConcurrency: normalizePositiveInt(
      raw.channelConcurrency,
      current.channelConcurrency
    ),
    lockTimeoutSeconds: Math.max(
      30,
      normalizePositiveInt(
        raw.lockTimeoutSeconds,
        current.lockTimeoutSeconds
      )
    ),
    maxAttempts: normalizePositiveInt(raw.maxAttempts, current.maxAttempts),
  };
}

async function settingsResponse(config: Awaited<ReturnType<typeof getSystemConfig>>) {
  const featureFlags = { ...config.featureFlags, chatPageEnabled: await isChatPageEnabled() };
  const { easyPay, zPay } = config.payment;
  const payment = {
    ...config.payment,
    easyPay: { ...easyPay, apiKey: '', hasApiKey: Boolean(easyPay.apiKey) },
    zPay: { ...zPay, apiKey: '', hasApiKey: Boolean(zPay.apiKey) },
  };
  const official = await readAlipay().catch(() => null);
  const alipay = {
    ...(official || emptyAlipay),
    privateKey: '',
    hasPrivateKey: Boolean(official?.privateKey),
    unavailable: !official,
    warning: !hasPaymentKey()
      ? '\u8bf7\u8bbe\u7f6e PAYMENT_ENCRYPTION_KEY\uff0864 \u4f4d\u5341\u516d\u8fdb\u5236\uff09\u540e\u518d\u914d\u7f6e\u652f\u4ed8\u5b9d\u5b98\u65b9\u3002'
      : !official ? '\u65e0\u6cd5\u8bfb\u53d6\u652f\u4ed8\u5b9d\u5b98\u65b9\u914d\u7f6e\uff0c\u8bf7\u6838\u5bf9\u52a0\u5bc6\u5bc6\u94a5\u3001\u6570\u636e\u5e93\u548c\u65e7\u7248\u914d\u7f6e\u6587\u4ef6\u3002' : '',
  };
  return NextResponse.json({ success: true, data: { ...config, payment, featureFlags }, alipay });
}

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    
    if (!session?.user || session.user.role !== 'admin') {
      return NextResponse.json({ error: '无权限' }, { status: 403 });
    }

    const config = await getSystemConfig();
    return await settingsResponse(config);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : '获取配置失败' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    
    if (!session?.user || session.user.role !== 'admin') {
      return NextResponse.json({ error: '无权限' }, { status: 403 });
    }

    const updates = await request.json();

    // 如果后台地址发生变化，则清空旧的 admin token，强制下一次重新登录
    const current = await getSystemConfig();
    const nextUpdates: any = { ...updates };
    if (
      typeof updates.soraBackendUrl === 'string' &&
      updates.soraBackendUrl.trim() &&
      updates.soraBackendUrl.trim() !== (current.soraBackendUrl || '').trim()
    ) {
      nextUpdates.soraBackendToken = '';
    }

    if (updates.rateLimit && typeof updates.rateLimit === 'object') {
      const rateLimit = updates.rateLimit as Record<string, unknown>;
      nextUpdates.rateLimit = {
        imageMaxRequests: normalizePositiveInt(rateLimit.imageMaxRequests, current.rateLimit.imageMaxRequests),
        imageWindowSeconds: normalizePositiveInt(rateLimit.imageWindowSeconds, current.rateLimit.imageWindowSeconds),
        videoMaxRequests: normalizePositiveInt(rateLimit.videoMaxRequests, current.rateLimit.videoMaxRequests),
        videoWindowSeconds: normalizePositiveInt(rateLimit.videoWindowSeconds, current.rateLimit.videoWindowSeconds),
      };
    }

    if (updates.featureFlags && typeof updates.featureFlags === 'object') {
      const featureFlags = updates.featureFlags as Record<string, unknown>;
      nextUpdates.featureFlags = {
        squareEnabled:
          typeof featureFlags.squareEnabled === 'boolean'
            ? featureFlags.squareEnabled
            : current.featureFlags.squareEnabled,
        gachaEnabled:
          typeof featureFlags.gachaEnabled === 'boolean'
            ? featureFlags.gachaEnabled
            : current.featureFlags.gachaEnabled,
        characterCardEnabled:
          typeof featureFlags.characterCardEnabled === 'boolean'
            ? featureFlags.characterCardEnabled
            : current.featureFlags.characterCardEnabled,
      };
    }

    if (updates.inviteSettings && typeof updates.inviteSettings === 'object') {
      const inviteSettings = updates.inviteSettings as Record<string, unknown>;
      nextUpdates.inviteSettings = {
        policy: invitePolicy(inviteSettings.policy, current.inviteSettings.policy),
        enabled:
          typeof inviteSettings.enabled === 'boolean'
            ? inviteSettings.enabled
            : current.inviteSettings.enabled,
        rewardEnabled:
          typeof inviteSettings.rewardEnabled === 'boolean'
            ? inviteSettings.rewardEnabled
            : current.inviteSettings.rewardEnabled,
        inviteeBonusPoints: normalizeNonNegativeInt(
          inviteSettings.inviteeBonusPoints,
          current.inviteSettings.inviteeBonusPoints
        ),
        inviterBonusPoints: normalizeNonNegativeInt(
          inviteSettings.inviterBonusPoints,
          current.inviteSettings.inviterBonusPoints
        ),
      };
    }

    if (updates.imageStorage !== undefined) {
      nextUpdates.imageStorage = normalizeImageStorage(
        updates.imageStorage,
        current.imageStorage
      );
    }

    if (updates.emailVerification !== undefined) {
      nextUpdates.emailVerification = normalizeEmailVerification(
        updates.emailVerification,
        current.emailVerification
      );
    }

    if (updates.payment !== undefined) {
      nextUpdates.payment = normalizePaymentConfig(
        updates.payment,
        current.payment
      );
    }

    if (updates.generationQueue !== undefined) {
      nextUpdates.generationQueue = normalizeGenerationQueueConfig(
        updates.generationQueue,
        current.generationQueue
      );
    }

    let official: AlipayConfig | undefined;
    if (updates.alipay && typeof updates.alipay === 'object') {
      const raw = updates.alipay;
      const previous = await readAlipay().catch(() => null);
      if (!previous) {
        return NextResponse.json({ error: '\u652f\u4ed8\u5b9d\u914d\u7f6e\u8bfb\u53d6\u5931\u8d25\uff0c\u5df2\u963b\u6b62\u8986\u76d6\u539f\u914d\u7f6e' }, { status: 409 });
      }
      official = {
        enabled: raw.enabled === true,
        appId: normalizeString(raw.appId, previous.appId),
        sellerId: normalizeString(raw.sellerId, previous.sellerId),
        privateKey: normalizeString(raw.privateKey) || previous.privateKey,
        alipayPublicKey: normalizeString(raw.alipayPublicKey, previous.alipayPublicKey),
        mobileWeb: raw.mobileWeb === true,
        desktopWeb: raw.desktopWeb !== false,
        precreate: raw.precreate === true,
        priority: raw.priority === 'qr' ? 'qr' : 'web',
      };
      delete nextUpdates.alipay;
      if (official.enabled) {
        const error = validateAlipay(official, (nextUpdates.payment || current.payment).serverBaseUrl);
        if (error) return NextResponse.json({ error }, { status: 400 });
      }
      if (JSON.stringify(official) === JSON.stringify({
        ...previous, desktopWeb: previous.desktopWeb !== false,
        precreate: !!previous.precreate, priority: previous.priority ?? 'web',
      })) official = undefined;
      if (official && !hasPaymentKey()) {
        return NextResponse.json({ error: '\u8bf7\u5148\u8bbe\u7f6e PAYMENT_ENCRYPTION_KEY' }, { status: 400 });
      }
    }

    const config = await updateSystemConfig(nextUpdates, official);

    if (nextUpdates.inviteSettings) {
      const inviteSettings = config.inviteSettings;
      const inviteeBonusPoints = inviteSettings.rewardEnabled
        ? inviteSettings.inviteeBonusPoints
        : 0;
      const inviterBonusPoints = inviteSettings.rewardEnabled
        ? inviteSettings.inviterBonusPoints
        : 0;
      await syncUnusedInviteCodeBonuses(inviteeBonusPoints, inviterBonusPoints);
    }

    const chatPageEnabled = updates.featureFlags?.chatPageEnabled;
    if (typeof chatPageEnabled === 'boolean' && chatPageEnabled !== await isChatPageEnabled()) {
      await setChatPageEnabled(chatPageEnabled);
    }
    return await settingsResponse(config);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : '更新配置失败' },
      { status: 500 }
    );
  }
}
