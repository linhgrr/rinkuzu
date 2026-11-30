import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import enAdmin from '../../../../../messages/en/admin.json';
import viAdmin from '../../../../../messages/vi/admin.json';
import type { VisitFunnelWeekViewModel } from '@/features/admin/stats/types/admin-stats-view-model';

import { VisitFunnelTable } from './VisitFunnelTable';

const WEEKS: VisitFunnelWeekViewModel[] = [
  {
    isoWeek: '2026-W49',
    monday: '2026-11-30',
    counted: true,
    pageLoads: 1234,
    guestStarts: 56,
    guestCompleted: 21,
    signups: 9,
    inProgress: true,
  },
  {
    isoWeek: '2026-W48',
    monday: '2026-11-23',
    counted: false,
    pageLoads: 0,
    guestStarts: 0,
    guestCompleted: 14,
    signups: 7,
    inProgress: false,
  },
];

function translator(messages: Record<string, unknown>) {
  return (key: string) => {
    const value = messages[key];
    if (typeof value !== 'string') throw new Error(`missing message ${key}`);
    return value;
  };
}

function cells(isoWeek: string): string[] {
  const table = screen.getByRole('table');
  const row = within(table)
    .getByRole('rowheader', { name: new RegExp(isoWeek) })
    .closest('tr');
  if (!row) throw new Error(`no row for ${isoWeek}`);
  return within(row)
    .getAllByRole('cell')
    .map((cell) => cell.textContent ?? '');
}

describe('VisitFunnelTable (RIN-1954)', () => {
  it('en: one row per week, visits to signups, lower-bound label', () => {
    render(<VisitFunnelTable weeks={WEEKS} t={translator(enAdmin)} />);

    const table = screen.getByRole('table', {
      name: 'Visits, guest starts, guest completed and signups by week',
    });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((header) => header.textContent),
    ).toEqual([
      'Week',
      'Origin page loads (lower bound)',
      'Guest starts',
      'Guest completed',
      'Signups',
    ]);
    expect(cells('2026-W49')).toEqual(['1234', '56', '21', '9']);
    expect(cells('2026-W48')).toEqual(['No visits counted yet', '14', '7']);
  });

  it('caps the caption line length (RIN-1970: about 186 characters per line at 1440 px)', () => {
    render(<VisitFunnelTable weeks={WEEKS} t={translator(enAdmin)} />);

    expect(screen.getByText(enAdmin.visitFunnelCaption)).toHaveClass('max-w-prose');
  });

  it('vi: same rows with the Vietnamese copy', () => {
    render(<VisitFunnelTable weeks={WEEKS} t={translator(viAdmin)} />);

    expect(
      screen.getByRole('table', {
        name: 'Lượt truy cập, khách bắt đầu, khách hoàn thành và đăng ký theo tuần',
      }),
    ).toBeInTheDocument();
    expect(cells('2026-W49')).toEqual(['1234', '56', '21', '9']);
    expect(cells('2026-W48')).toEqual(['Chưa ghi nhận lượt truy cập', '14', '7']);
    expect(
      screen.getByRole('heading', { name: 'Từ lượt truy cập đến đăng ký' }),
    ).toBeInTheDocument();
  });
});
