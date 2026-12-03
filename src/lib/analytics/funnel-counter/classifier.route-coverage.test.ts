import { readdirSync } from 'node:fs';
import { join, posix, relative, sep } from 'node:path';

import { expect, it } from 'vitest';

import { classifyPageLoad } from './classifier';

const localeDir = join(process.cwd(), 'src', 'app', '[locale]');
const otherRoutes = new Set([
  '/users/[userId]', // Public learner profiles have no dedicated funnel group.
]);
const headers = new Headers({ accept: 'text/html', 'user-agent': 'Mozilla/5.0' });
const query = new URLSearchParams();
const sampleParam = '64b000000000000000000001';

const pages = readdirSync(localeDir, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && /^page\.(?:tsx|ts|jsx|js|mdx)$/.test(entry.name))
  .map((entry) => relative(localeDir, entry.parentPath).split(sep).filter(Boolean))
  .filter((segments) => !segments.some((segment) => segment.startsWith('_')))
  .map((segments) =>
    segments.filter((segment) => !/^\(.*\)$/.test(segment) && !segment.startsWith('@')),
  )
  .map((segments) => (segments[0] === 'signed-out' ? segments.slice(1) : segments));

const routes = [...new Set(pages.map((segments) => `/${segments.join('/')}`))].sort();

it.each(routes)('classifies the GET page %s', (route) => {
  const pathname = route.replace(/\[\[\.\.\.[^\]]+\]\]|\[[^\]]+\]/g, sampleParam);
  const paths = [pathname];
  if (/\/\[\[\.\.\.[^\]]+\]\]$/.test(route)) paths.push(posix.dirname(pathname));

  for (const path of paths) {
    const group = classifyPageLoad('GET', `/vi${path}`, headers, query)?.routeGroup;
    if (otherRoutes.has(route)) {
      expect(group).toBe('other');
    } else {
      expect(group).toEqual(expect.any(String));
      expect(group).not.toBe('other');
    }
  }
});
