/** Product analytics event names (kept apart from the client so it stays under max-lines). */
export type AnalyticsEventName =
  | 'signup_started'
  | 'signup_completed'
  | 'login_completed'
  | 'pdf_upload_started'
  /** The upload was accepted by the processing queue, not that processing succeeded. */
  | 'pdf_upload_completed'
  | 'pdf_upload_failed'
  /** Terminal pipeline outcomes, emitted once per job run or draft. */
  | 'pipeline_completed'
  | 'pipeline_failed'
  | 'adaptive_session_started'
  | 'adaptive_answer_submitted'
  | 'first_question_answered'
  /** One quiz start; props `mode` (quick or full) and `question_count` (RIN-933); a guest draft's first start adds `guest_source` and `ms_to_first_question` (RIN-1937). */
  | 'quiz_started'
  | 'quiz_completed'
  /** Skip on the post-sign-in starter quiz intro (RIN-913). */
  | 'starter_quiz_skipped'
  /** Result-page week-1 return loop (RIN-917); props only `campaign` and `missed_count`. */
  | 'retry_missed_clicked'
  | 'try_another_quiz_clicked'
  | 'review_email_opt_in'
  /** Premium preview result card (RIN-1725); props only `cta`: unlock, upgrade or free_quiz. */
  | 'premium_preview_cta_clicked'
  /** Result-page share of a public quiz (RIN-1179); props only quizId, method, mode, isGuest. */
  | 'quiz_result_shared'
  /** Server side, once per activation nudge accepted by the provider (RIN-999); props `trigger`, `locale`. */
  | 'activation_email_sent'
  /** Server side, first tracked CTA click of an activation nudge (RIN-1000); props `locale` only. */
  | 'activation_email_clicked'
  /** Server side, guest quiz from the visitor's own PDF (RIN-1446); props `locale`, `entry` (+ `reason`). */
  | 'guest_draft_started'
  /**
   * Server side, the guest draft became playable (RIN-1619): first batch, or the whole set
   * when no partial step; props `locale`, `entry`, `source`, `ms_since_submit`.
   */
  | 'guest_draft_first_batch_ready'
  | 'guest_draft_ready'
  | 'guest_draft_failed'
  /** Server side, a guest draft became a quiz in the new account (RIN-1447); props `locale`, `entry`. */
  | 'guest_draft_claimed'
  /** Server side, a guest draft start refused by a cap (RIN-2072); props `scope` (ip or daily), `source`, `file_type`, `locale`, `entry`. */
  | 'guest_draft_refused'
  /** Guest results claimed after sign-in; carries `count` only (RIN-912). */
  | 'guest_attempt_claimed'
  /** Guest result card that leads with the 2-day review offer (RIN-1712); props only `count_wrong`, `entry`. */
  | 'guest_review_offer_shown'
  | 'guest_review_offer_clicked'
  /** Guest resume banner (RIN-1710); props only `page` and `claim_age_hours`. */
  | 'guest_resume_banner_shown'
  | 'guest_resume_banner_clicked'
  | 'guest_resume_banner_dismissed'
  /** Homepage CTA click (RIN-1178); props only `cta`, `position` and `locale`. */
  | 'landing_cta_clicked'
  /** Paywall funnel (RIN-1269); props only `locale`, `plan` (plan id or null) and `source`. */
  | 'pricing_viewed'
  | 'upgrade_clicked'
  | 'checkout_started'
  /** Server side, once per new checkout order (RIN-1269); anonymous, props `locale`, `plan`, `country`. */
  | 'checkout_started_server';
