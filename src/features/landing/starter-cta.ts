import { ROUTES } from '@/shared/constants/routes';
import { LANDING_ENTRY } from '@/shared/constants/starter-quiz';

/** Let the redirect retry starter resolution when the cached page has no eligible starter. */
export const LANDING_STARTER_FALLBACK_HREF = `${ROUTES.TRY}?entry=${LANDING_ENTRY}`;
