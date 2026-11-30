import type {
  ActivationFunnelWeekViewModel,
  AfterSignInStagesViewModel,
} from '@/features/admin/stats/types/admin-stats-view-model';

type TranslateFn = (key: string) => string;

const STAGES: Array<{ key: keyof AfterSignInStagesViewModel; label: string }> = [
  { key: 'draftReady', label: 'afterSignInDraftReady' },
  { key: 'draftFailed', label: 'afterSignInDraftFailed' },
  { key: 'draftInProgress', label: 'afterSignInDraftInProgress' },
  { key: 'openedQuizNoSubmit', label: 'afterSignInOpenedQuizNoSubmit' },
  { key: 'noAction', label: 'afterSignInNoAction' },
];

/** Same dash as the funnel table above, for a week with nobody to split. */
const DASH = '–';

const COLUMNS = ['total', ...STAGES.map(({ key }) => key)] as const;

/** Row total (signedIn − startedQuiz), then the five stages; all dashes when there is nothing to split. */
function rowCells(week: ActivationFunnelWeekViewModel): Array<{ key: string; text: string }> {
  const total = week.signedIn - week.startedQuiz;
  const stages = week.afterSignIn;
  if (total <= 0 || stages === null) return COLUMNS.map((key) => ({ key, text: DASH }));
  return [
    { key: 'total', text: String(total) },
    ...STAGES.map(({ key }) => ({ key, text: String(stages[key]) })),
  ];
}

function StageRow({ week, t }: { week: ActivationFunnelWeekViewModel; t: TranslateFn }) {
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
      {rowCells(week).map((cell) => (
        <td key={cell.key} className="px-3 py-2 text-right tabular-nums">
          {cell.text}
        </td>
      ))}
    </tr>
  );
}

function FailureReasons({ weeks, t }: { weeks: ActivationFunnelWeekViewModel[]; t: TranslateFn }) {
  const withFailures = weeks.filter((week) => week.draftFailedBySource.length > 0);
  if (withFailures.length === 0) return null;
  return (
    <div className="mt-4">
      <h4 id="after-sign-in-failures-title" className="mb-2 text-xs font-semibold text-neutral-700">
        {t('afterSignInFailuresTitle')}
      </h4>
      <ul
        aria-labelledby="after-sign-in-failures-title"
        className="space-y-1 text-xs leading-5 text-neutral-600"
      >
        {withFailures.map((week) => (
          <li key={week.isoWeek}>
            <span className="font-medium text-neutral-900">{week.isoWeek}</span>
            {': '}
            {week.draftFailedBySource
              .map((row) => `${row.source} · ${row.reason} · ${row.count}`)
              .join(', ')}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Signed-in learners who started no quiz within 7 days, split by the furthest
 * stage reached (RIN-1957). Hidden for a response cached before the field existed.
 */
export function AfterSignInTable({
  weeks,
  t,
}: {
  weeks: ActivationFunnelWeekViewModel[];
  t: TranslateFn;
}) {
  if (!weeks.some((week) => week.afterSignIn !== null)) return null;
  return (
    <section className="mt-6" aria-labelledby="after-sign-in-title">
      <h3 id="after-sign-in-title" className="mb-1 text-sm font-semibold text-neutral-900">
        {t('afterSignInTitle')}
      </h3>
      <p className="mb-3 text-xs leading-5 text-neutral-500">{t('afterSignInHint')}</p>
      <div className="overflow-x-auto rounded-lg border border-line">
        <table aria-label={t('afterSignInTableLabel')} className="w-full text-sm text-neutral-700">
          <thead className="bg-neutral-50 text-xs text-neutral-600">
            <tr>
              <th scope="col" className="sticky left-0 bg-neutral-50 px-3 py-2 text-left">
                {t('activationFunnelWeek')}
              </th>
              <th scope="col" className="px-3 py-2 text-right whitespace-nowrap">
                {t('afterSignInTotal')}
              </th>
              {STAGES.map(({ key, label }) => (
                <th key={key} scope="col" className="px-3 py-2 text-right whitespace-nowrap">
                  {t(label)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeks.map((week) => (
              <StageRow key={week.isoWeek} week={week} t={t} />
            ))}
          </tbody>
        </table>
      </div>
      <FailureReasons weeks={weeks} t={t} />
    </section>
  );
}
