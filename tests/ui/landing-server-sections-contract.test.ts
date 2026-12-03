import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const HOME_DIR = path.resolve(__dirname, '../../src/features/landing/components/home');

/**
 * RIN-1514: these landing sections only render markup, copy for both locales and the
 * client-side `Reveal` wrapper. As client components, all of that shipped in the
 * landing's first-load JS, which loads and runs before the hero's first paint on mobile.
 * As server components they keep the same HTML; only `Reveal` stays a client island.
 */
const SERVER_SECTIONS = [
  'Metrics.tsx',
  'StruggleSection.tsx',
  'HowItWorks.tsx',
  'CoreIntelligence.tsx',
];

describe('landing sections stay server components', () => {
  it.each(SERVER_SECTIONS)('%s has no "use client" directive', (file) => {
    const source = readFileSync(path.join(HOME_DIR, file), 'utf8');

    expect(source).not.toMatch(/^\s*['"]use client['"]/m);
  });

  it('keeps Reveal as the client island the sections use', () => {
    const source = readFileSync(path.join(HOME_DIR, 'Reveal.tsx'), 'utf8');

    expect(source).toMatch(/^'use client';/);
  });
});

describe('Core Intelligence narrow layout', () => {
  const source = readFileSync(path.join(HOME_DIR, 'CoreIntelligence.tsx'), 'utf8');

  it('uses a 27px heading below 375px and preserves the wider heading sizes', () => {
    const headingClasses = source.match(/<h2 className="([^"]+)"/)?.[1]?.split(' ');

    expect(headingClasses).toEqual(
      expect.arrayContaining(['text-4xl', '[@media(width<375px)]:text-[27px]', 'xl:text-[48px]']),
    );
    expect(headingClasses).not.toContain('text-[27px]');
  });

  it('applies the 300px minimum card width only from 375px upward', () => {
    const cardMinimums = source.match(/\S*min-w-\[300px\]/g);

    expect(cardMinimums).toEqual(Array(4).fill('min-[375px]:min-w-[300px]'));
  });
});
