const withBundleAnalyzer = require('@next/bundle-analyzer')({
  enabled: process.env.ANALYZE === 'true',
});

const createNextIntlPlugin = require('next-intl/plugin');
const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

function requireOriginEnv(name) {
  const value = process.env[name];
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`${name} is required`);
  }
  const raw = value.trim();

  try {
    return new URL(raw.includes('://') ? raw : `https://${raw}`).origin;
  } catch {
    throw new Error(`${name} must be a valid URL`);
  }
}

const objectStorageConnectOrigin = requireOriginEnv('OBJECT_STORAGE_ENDPOINT_EXTERNAL');

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  output: 'standalone',
  poweredByHeader: false,
  typescript: {
    // The full production graph currently exceeds Vercel's 8 GB build limit, so
    // Vercel compiles the bundle without the check.
    //
    // `NEXT_SKIP_TYPECHECK` is for the other case: a build whose types have
    // already been checked. `next build` re-checks the whole program, which is
    // five of the six minutes it takes, and in CI three separate jobs paid that
    // toll for an answer the static-analysis job had already produced. It is an
    // explicit flag rather than a test on `CI` so that a build which skipped the
    // check says so where anyone can grep for it — and it is only ever set
    // beside a typecheck that actually runs, never as a way past a red one.
    ignoreBuildErrors: process.env.VERCEL === '1' || process.env.NEXT_SKIP_TYPECHECK === '1',
  },
  turbopack: {
    root: __dirname,
  },
  serverExternalPackages: ['pdf-lib'],
  outputFileTracingIncludes: {
    // content/blog: blog routes read their posts at render time (src/lib/blog/content.ts).
    '/*': ['./messages/**/*', './content/blog/**/*.mdx'],
    // The blog share-image route reads its font at render time (RIN-1330).
    '/[locale]/blog/[slug]/og.png': ['./assets/fonts/BeVietnamPro-Bold.ttf'],
  },
  async redirects() {
    return [
      {
        source: '/:path*',
        has: [
          {
            type: 'host',
            value: 'rinkuzu.app',
          },
        ],
        destination: 'https://www.rinkuzu.app/:path*',
        permanent: true,
      },
      // RIN-2242: plain HTTP on www answers one 308 to HTTPS. Cloudflare passes the
      // visitor's scheme as X-Forwarded-Proto through the tunnel and the access-log
      // proxy. Only an explicit `http` on the production host redirects: the
      // container healthcheck, local runs and CI send no such header, so they never
      // loop. The apex rule above already sends every scheme to https://www.
      {
        source: '/:path*',
        has: [
          {
            type: 'host',
            value: 'www\\.rinkuzu\\.app',
          },
          {
            type: 'header',
            key: 'x-forwarded-proto',
            value: 'http',
          },
        ],
        destination: 'https://www.rinkuzu.app/:path*',
        permanent: true,
      },
      {
        source: '/:path*',
        has: [
          {
            type: 'host',
            value: 'quizz-ck.vercel.app',
          },
        ],
        destination: 'https://www.rinkuzu.app/:path*',
        permanent: true,
      },
      // The old feature name. Unprefixed paths go straight to the default locale,
      // so the old URL takes one hop, not two (RIN-2242).
      {
        source: '/adaptive-learning',
        destination: '/vi/adaptive',
        permanent: true,
      },
      {
        source: '/adaptive-learning/:path*',
        destination: '/vi/adaptive/:path*',
        permanent: true,
      },
      {
        source: '/:locale(vi|en)/adaptive-learning',
        destination: '/:locale/adaptive',
        permanent: true,
      },
      {
        source: '/:locale(vi|en)/adaptive-learning/:path*',
        destination: '/:locale/adaptive/:path*',
        permanent: true,
      },
      {
        source: '/api/adaptive-learning/:path*',
        destination: '/api/adaptive/:path*',
        permanent: true,
      },
      {
        source: '/vi/explore/cong-nghe-phan-mem-chuong-6-9',
        destination: '/vi/explore/cong-nghe-phan-mem',
        permanent: true,
      },
    ];
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=31536000; includeSubDomains; preload',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'Permissions-Policy',
            // Control sensitive browser features: disable camera/mic/location/geolocation/payment
            value: 'camera=(), microphone=(), geolocation=(), payment=()',
          },
          {
            key: 'Content-Security-Policy',
            // NOTE: Next.js injects inline hydration/runtime scripts.
            // Keep 'unsafe-inline' unless migrating to nonce/hash-based CSP.
            // Do NOT use 'strict-dynamic' without nonce/hash, or inline scripts can be blocked.
            value: [
              "default-src 'self'",
              // us-assets.i.posthog.com serves posthog-js's remote config (config.js + /config).
              "script-src 'self' 'unsafe-eval' 'unsafe-inline' https://www.googletagmanager.com https://www.google-analytics.com https://us-assets.i.posthog.com",
              "style-src 'self' 'unsafe-inline'",
              "img-src 'self' data: https: blob:",
              "font-src 'self' data:",
              "media-src 'self' https://d8j0ntlcm91z4.cloudfront.net https://*.cloudfront.net",
              [
                "connect-src 'self' blob: data:",
                'https://www.googletagmanager.com',
                'https://www.google-analytics.com',
                'https://us.i.posthog.com',
                'https://us-assets.i.posthog.com',
                'https://raw.githack.com',
                'https://raw.githubusercontent.com',
                'https://api.iconify.design',
                'https://api.simplesvg.com',
                'https://api.unisvg.com',
                objectStorageConnectOrigin,
              ].join(' '),
              "frame-src 'none'",
              "object-src 'none'",
              "base-uri 'self'",
              "form-action 'self'",
            ].join('; '),
          },
        ],
      },
      {
        source: '/api/(.*)',
        headers: [
          {
            key: 'X-Robots-Tag',
            value: 'noindex, nofollow',
          },
        ],
      },
    ];
  },
  // Server Actions are enabled by default.
  reactCompiler: true,
  experimental: {
    optimizePackageImports: ['react-icons', 'react-markdown', 'lucide-react', 'framer-motion'],
  },
  images: {
    // Shared with UserAvatar so it only asks the optimizer for hosts it accepts (RIN-1531).
    remotePatterns: /** @type {import('next/dist/shared/lib/image-config').RemotePattern[]} */ (
      require('./src/lib/images/remote-patterns.json')
    ),
    // Keep optimization enabled by default for better LCP/SEO.
    // Set NEXT_IMAGE_UNOPTIMIZED=true only when debugging image delivery issues.
    unoptimized: process.env.NEXT_IMAGE_UNOPTIMIZED === 'true',
  },
  compiler: {
    // Drop verbose logs from production bundles while keeping actionable errors/warnings.
    removeConsole: process.env.NODE_ENV === 'production' ? { exclude: ['error', 'warn'] } : false,
  },
};

module.exports = async () => {
  const { withSerwist } = await import('@serwist/turbopack');
  return withBundleAnalyzer(withSerwist(withNextIntl(nextConfig)));
};
