/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  
  // Image optimization
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: '**' },
      { protocol: 'http', hostname: '**' },
    ],
    minimumCacheTTL: 3600,
    deviceSizes: [640, 750, 828, 1080, 1200, 1920],
    imageSizes: [16, 32, 48, 64, 96, 128, 256],
  },
  
  experimental: {
    serverActions: {
      bodySizeLimit: '50mb',
    },
  },
  
  // Keep Next.js response compression enabled in production.
  compress: true,
  
  // Production response hardening.
  poweredByHeader: false,
  
  // Response headers for API freshness, static asset caching, and security.
  async headers() {
    return [
      {
        source: '/_next/static/:path*',
        headers: [
          // Let Next.js choose cache lifetimes for development and production assets.
          { key: 'Vary', value: 'Accept-Encoding' },
        ],
      },
      {
        source: '/api/:path((?!media/).*)',
        headers: [
          { key: 'Cache-Control', value: 'no-store, max-age=0' },
        ],
      },
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-XSS-Protection', value: '1; mode=block' },
        ],
      },
    ];
  },
};

const { PHASE_DEVELOPMENT_SERVER } = require('next/constants');

module.exports = (phase) => {
  // Keep the studio preview from overwriting the default dev server's manifests.
  if (phase === PHASE_DEVELOPMENT_SERVER && process.env.PORT === '3178') {
    return { ...nextConfig, distDir: '.next-dev-3178' };
  }
  return nextConfig;
};
