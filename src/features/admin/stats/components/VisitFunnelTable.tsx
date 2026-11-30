import type { VisitFunnelWeekViewModel } from '@/features/admin/stats/types/admin-stats-view-model';

type TranslateFn = (key: string) => string;

const COLUMNS = [
  'visitFunnelVisits',
  'visitFunnelGuestStarts',
  'visitFunnelGuestCompleted',
  'visitFunnelSignups',
] as const;

function VisitRow({ week, t }: { week: VisitFunnelWeekViewModel; t: TranslateFn }) {
  return (
    <tr className="border-t border-line">
      <th
        scope="row"
        className="sticky left-0 bg-white px-3 py-2 text-left font-medium whitespace-nowrap text-neutral-900"
      >
        <span className="block">{week.isoWeek}</span>
        <span className="block text-xs font-normal text-neutral-500">{week.monday}</span>
        {week.inProgress ? (
          <span className="mt-1 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
            {t('activationFunnelInProgress')}
          </span>
        ) : null}
      </th>
      {week.counted ? (
        <>
          <td className="px-3 py-2 text-right tabular-nums">{week.pageLoads}</td>
          <td className="px-3 py-2 text-right tabular-nums">{week.guestStarts}</td>
        </>
      ) : (
        // Visits and guest starts come from the same counter: one note for both.
        <td colSpan={2} className="px-3 py-2 text-right text-neutral-500">
          {t('visitFunnelNotCounted')}
        </td>
      )}
      <td className="px-3 py-2 text-right tabular-nums">{week.guestCompleted}</td>
      <td className="px-3 py-2 text-right tabular-nums">{week.signups}</td>
    </tr>
  );
}

/** Visit to guest start to guest completed to signup per week (RIN-1954): counts only. */
export function VisitFunnelTable({
  weeks,
  t,
}: {
  weeks: VisitFunnelWeekViewModel[];
  t: TranslateFn;
}) {
  return (
    <section className="mt-6" aria-labelledby="visit-funnel-title">
      <h3 id="visit-funnel-title" className="mb-2 text-sm font-semibold text-neutral-900">
        {t('visitFunnelTitle')}
      </h3>
      <div className="overflow-x-auto rounded-lg border border-line">
        <table
          aria-label={t('visitFunnelTableLabel')}
          className="w-full min-w-[560px] text-sm text-neutral-700"
        >
          <thead className="bg-neutral-50 text-xs text-neutral-600">
            <tr>
              <th scope="col" className="sticky left-0 bg-neutral-50 px-3 py-2 text-left">
                {t('visitFunnelWeek')}
              </th>
              {COLUMNS.map((key) => (
                <th key={key} scope="col" className="px-3 py-2 text-right">
                  {t(key)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeks.map((week) => (
              <VisitRow key={week.isoWeek} week={week} t={t} />
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs leading-5 text-neutral-500">{t('visitFunnelCaption')}</p>
    </section>
  );
}
