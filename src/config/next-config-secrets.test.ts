import { createRequire } from 'node:module';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const requireFromTest = createRequire(import.meta.url);
const forbiddenServerEnv = ['MONGODB_URI', 'AUTH_SECRET', 'JWT_EXPIRES_IN'] as const;

describe('Next.js configuration', () => {
  beforeAll(() => {
    vi.stubEnv('OBJECT_STORAGE_ENDPOINT_EXTERNAL', 'https://storage.example.test');
    for (const name of forbiddenServerEnv) {
      vi.stubEnv(name, `server-only-${name.toLowerCase()}`);
    }
  });

  afterAll(() => {
    vi.unstubAllEnvs();
  });

  it('does not expose server-only secrets through next.config env', async () => {
    const createNextConfig = requireFromTest('../../next.config.js') as () => Promise<{
      env?: Record<string, unknown>;
    }>;
    const nextConfig = await createNextConfig();
    const exposedEnv = nextConfig.env ?? {};

    for (const name of forbiddenServerEnv) {
      expect(exposedEnv).not.toHaveProperty(name);
      expect(Object.values(exposedEnv)).not.toContain(process.env[name]);
    }
  });

  it('permanently redirects the merged software engineering hub to a path-only destination', async () => {
    const createNextConfig = requireFromTest('../../next.config.js') as () => Promise<{
      redirects: () => Promise<{ source: string; destination: string; permanent: boolean }[]>;
    }>;
    const nextConfig = await createNextConfig();

    expect(await nextConfig.redirects()).toContainEqual({
      source: '/vi/explore/cong-nghe-phan-mem-chuong-6-9',
      destination: '/vi/explore/cong-nghe-phan-mem',
      permanent: true,
    });
  });
});
