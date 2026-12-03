'use client';

import { Link } from '@/i18n/navigation';
import { Suspense, useState } from 'react';
import { signIn } from 'next-auth/react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

import { registerAccount } from '@/features/auth/api/auth-api';
import { readGuestClaims } from '@/features/quiz/lib/guest-claims';
import { readGuestDraftClaims } from '@/features/quiz/lib/guest-draft-claims';
import { ApiResponseError } from '@/lib/api/client';
import { useApiErrorMessage } from '@/lib/api/use-api-error';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Card } from '@/components/ui/Card';
import {
  HiOutlineMail,
  HiOutlineLockClosed,
  HiOutlineExclamationCircle,
  HiOutlineCheckCircle,
  HiCheck,
  HiOutlineEye,
  HiOutlineEyeOff,
} from 'react-icons/hi';
import { GoogleAuthButton } from '@/features/auth/components/GoogleAuthButton';
import { PasswordStrengthMeter } from '@/features/auth/components/PasswordStrengthMeter';
import { emailSchema, passwordSchema } from '@/lib/validation/auth';
import { usePasswordStrength } from '@/lib/validation/usePasswordStrength';
import {
  forwardableAuthCallback,
  resolveAuthCallback,
  withAuthCallback,
} from '@/lib/routing/auth-callback';
import { replaceBrowserLocation } from '@/lib/routing/browser-navigation';
import { ROUTES } from '@/shared/constants/routes';
import { captureAnalyticsEvent, markAnalyticsGoogleAuthPending } from '@/lib/analytics/client';

interface RegisterFormProps {
  locale: string;
  googleEnabled?: boolean;
  /** Temporary (RIN-1902): sign the learner in right after signup, without email verification. */
  allowUnverifiedSignIn?: boolean;
  /** Called with the safe callback path (or null) so sign-in keeps it. */
  onSwitchMode?: (callbackUrl: string | null) => void;
}

const formSchema = z
  .object({
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string(),
    agreeTerms: z.boolean().refine((v) => v === true, { message: 'mustAgreeTerms' }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'passwordsDoNotMatch',
  });

type FormValues = z.infer<typeof formSchema>;

const FIELD_ERROR_KEY: Record<keyof FormValues, string> = {
  email: 'invalidEmailFormat',
  password: 'passwordMinLengthError',
  confirmPassword: 'passwordsDoNotMatch',
  agreeTerms: 'mustAgreeTerms',
};

type PasswordCriterion = {
  id: string;
  label: string;
  met: boolean;
};

/**
 * Temporary (RIN-1902): signs the new learner in with the password they just chose and
 * navigates to the callback. Any failure (including a neutral register answer for an
 * existing account with another password) returns false, so the caller shows "check your
 * email" and nothing reveals whether the account existed.
 */
async function signInAfterSignup(
  values: { email: string; password: string },
  callbackUrl: string,
  locale: string,
): Promise<boolean> {
  try {
    const result = await signIn('credentials', {
      email: values.email,
      password: values.password,
      redirect: false,
      callbackUrl,
      locale,
    });
    if (!result?.ok || result.error || result.code || !result.url) return false;
    replaceBrowserLocation(result.url);
    return true;
  } catch {
    return false;
  }
}

function RegisterSuccessState({ title, message }: { title: string; message: string }) {
  return (
    <div className="animate-fadeInUp text-center">
      <HiOutlineCheckCircle className="mx-auto size-12 text-green-500" aria-hidden="true" />
      <h2 className="mt-4 text-2xl font-semibold text-ink">{title}</h2>
      <p className="mt-2 text-body text-ink-muted">{message}</p>
    </div>
  );
}

function PasswordCriteriaCard({
  title,
  criteria,
}: {
  title: string;
  criteria: PasswordCriterion[];
}) {
  return (
    <div id="password-criteria" className="rounded-2xl border border-line bg-accent-soft/40 p-4">
      <h2 className="mb-2 text-sm font-semibold text-ink">{title}</h2>
      <ul className="space-y-1 text-xs text-ink-muted">
        {criteria.map((criterion) => (
          <li
            key={criterion.id}
            className={`flex items-center transition-colors ${
              criterion.met ? 'text-green-600' : 'text-ink-muted'
            }`}
          >
            <HiCheck
              className={`mr-2 size-3 ${criterion.met ? 'text-green-500' : 'text-neutral-warm-5'}`}
              strokeWidth={3}
            />
            {criterion.label}
          </li>
        ))}
      </ul>
    </div>
  );
}

function RegisterFormContent({
  locale,
  googleEnabled = false,
  allowUnverifiedSignIn = false,
  onSwitchMode,
}: RegisterFormProps) {
  const t = useTranslations('auth');
  const apiErrorMessage = useApiErrorMessage();
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [serverSuccess, setServerSuccess] = useState<string | null>(null);
  const [navigationPending, setNavigationPending] = useState(false);
  // Same guards as LoginForm: a guest who signs up from a quiz goes back to it.
  const searchParams = useSearchParams();
  const get = searchParams.get.bind(searchParams);
  const { browserUrl: callbackUrl } = resolveAuthCallback(get('callbackUrl'), locale);
  // Unprefixed path for the verification email and the sign-in link; null = dashboard.
  const forwardedCallback = forwardableAuthCallback(get('callbackUrl'));

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    mode: 'onTouched',
    defaultValues: { email: '', password: '', confirmPassword: '', agreeTerms: false },
  });
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting, isValid },
  } = form;

  const password = useWatch({ control: form.control, name: 'password' }) ?? '';
  const passwordStrength = usePasswordStrength(password);

  const passwordCriteria = [
    { id: 'min', label: t('passwordMinLength'), met: password.length >= 8 },
    { id: 'mix', label: t('passwordMixHint'), met: passwordStrength >= 3 },
    { id: 'unique', label: t('passwordUnique'), met: passwordStrength >= 2 },
  ] satisfies PasswordCriterion[];

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    captureAnalyticsEvent('signup_started', { method: 'credentials', locale });
    // The verification link may open in another browser: the server claims these
    // guest results when the email is verified (RIN-1310).
    const guestClaimTokens = readGuestClaims().map((claim) => claim.token);
    const guestDraftTokens = readGuestDraftClaims().map((claim) => claim.token);
    try {
      await registerAccount({
        email: values.email,
        password: values.password,
        ...(forwardedCallback ? { callbackUrl: forwardedCallback } : {}),
        ...(guestClaimTokens.length > 0 ? { guestClaimTokens } : {}),
        ...(guestDraftTokens.length > 0 ? { guestDraftTokens } : {}),
        locale,
      });
      if (allowUnverifiedSignIn && (await signInAfterSignup(values, callbackUrl, locale))) {
        setNavigationPending(true);
        return;
      }
      // Localized copy, not the server's English meta.message (RIN-756).
      setServerSuccess(t('checkEmailMessage'));
    } catch (error) {
      setServerError(
        error instanceof ApiResponseError && error.code === 'registration_method_mismatch'
          ? t('registrationMethodMismatch')
          : apiErrorMessage(error),
      );
    }
  });

  if (serverSuccess) {
    return <RegisterSuccessState title={t('checkEmailTitle')} message={serverSuccess} />;
  }

  const submitPending = isSubmitting || navigationPending;

  return (
    <div>
      {googleEnabled && (
        <GoogleAuthButton
          callbackUrl={callbackUrl}
          disabled={isSubmitting}
          onBeforeSignIn={() => {
            captureAnalyticsEvent('signup_started', { method: 'google', locale });
            markAnalyticsGoogleAuthPending(locale);
          }}
        />
      )}
      <form className="space-y-6" onSubmit={onSubmit} noValidate>
        <fieldset disabled={submitPending} className="space-y-6 disabled:opacity-60">
          <div>
            <Input
              label={t('emailAddress')}
              id="register-email"
              type="email"
              inputSize="lg"
              className="rounded-full"
              autoComplete="email"
              required
              placeholder={t('enterEmail')}
              icon={<HiOutlineMail className="size-5" />}
              aria-invalid={errors.email ? true : undefined}
              aria-describedby={errors.email ? 'register-email-error' : undefined}
              {...register('email')}
            />
            {errors.email && (
              <p id="register-email-error" className="mt-2 text-xs text-red-600">
                {t(FIELD_ERROR_KEY.email)}
              </p>
            )}
          </div>

          <div>
            <div className="relative">
              <Input
                label={t('password')}
                id="register-password"
                type={showPassword ? 'text' : 'password'}
                inputSize="lg"
                className="rounded-full pr-14"
                autoComplete="new-password"
                required
                placeholder={t('enterPassword')}
                icon={<HiOutlineLockClosed className="size-5" />}
                aria-invalid={errors.password ? true : undefined}
                aria-describedby={
                  errors.password
                    ? 'register-password-error password-criteria'
                    : password
                      ? 'password-strength'
                      : 'password-criteria'
                }
                {...register('password')}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-pressed={showPassword}
                aria-label={showPassword ? t('hidePassword') : t('showPassword')}
                className="absolute bottom-1 right-3 flex size-11 items-center justify-center rounded-full text-neutral-400 transition-colors hover:text-neutral-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-trust"
              >
                {showPassword ? (
                  <HiOutlineEyeOff className="size-5" aria-hidden="true" />
                ) : (
                  <HiOutlineEye className="size-5" aria-hidden="true" />
                )}
              </button>
            </div>
            {errors.password ? (
              <p id="register-password-error" className="mt-2 text-xs text-red-600">
                {t(FIELD_ERROR_KEY.password)}
              </p>
            ) : (
              password && <PasswordStrengthMeter id="password-strength" score={passwordStrength} />
            )}
          </div>

          <div>
            <Input
              label={t('confirmPassword')}
              id="register-confirm-password"
              type={showPassword ? 'text' : 'password'}
              inputSize="lg"
              className="rounded-full"
              autoComplete="new-password"
              required
              placeholder={t('confirmYourPassword')}
              icon={<HiCheck className="size-5" />}
              aria-invalid={errors.confirmPassword ? true : undefined}
              aria-describedby={
                errors.confirmPassword ? 'register-confirm-password-error' : undefined
              }
              {...register('confirmPassword')}
            />
            {errors.confirmPassword && (
              <p id="register-confirm-password-error" className="mt-2 text-xs text-red-600">
                {t(FIELD_ERROR_KEY.confirmPassword)}
              </p>
            )}
          </div>
        </fieldset>

        <PasswordCriteriaCard title={t('passwordRequirements')} criteria={passwordCriteria} />

        <div className="flow-root">
          {/* Without an error, the hit area extends into the existing gap before submit. */}
          <label className="-mb-6 flex min-h-11 items-start gap-2 pb-6 text-sm text-ink-muted has-[input[aria-invalid=true]]:mb-0 has-[input[aria-invalid=true]]:pb-0">
            <input
              type="checkbox"
              className="mt-0.5 size-4 rounded border-line text-brand-trust focus:ring-brand-trust"
              aria-invalid={errors.agreeTerms ? true : undefined}
              aria-describedby={errors.agreeTerms ? 'register-terms-error' : undefined}
              {...register('agreeTerms')}
            />
            <span>
              {t('agreeTermsCheckbox')}{' '}
              <Link
                href="/terms"
                className="font-medium text-brand-trust underline underline-offset-2 hover:text-brand-trust-hover"
                target="_blank"
                rel="noopener"
              >
                Terms
              </Link>{' '}
              ·{' '}
              <Link
                href="/privacy"
                className="font-medium text-brand-trust underline underline-offset-2 hover:text-brand-trust-hover"
                target="_blank"
                rel="noopener"
              >
                Privacy
              </Link>
            </span>
          </label>
          {errors.agreeTerms && (
            <p id="register-terms-error" className="mt-2 text-xs text-red-600">
              {t('mustAgreeTerms')}
            </p>
          )}
        </div>

        <div className="pt-2">
          <Button
            type="submit"
            loading={submitPending}
            disabled={submitPending || !isValid}
            aria-busy={submitPending}
            aria-label={submitPending ? t('creatingAccount') : undefined}
            size="lg"
            className="w-full rounded-full border-0 bg-brand-trust text-white shadow-sm hover:transform-none hover:bg-brand-trust-hover"
          >
            {submitPending ? t('creatingAccount') : t('createAccountButton')}
          </Button>
          {serverError && (
            <Card
              variant="bordered"
              className="mt-4 animate-fadeInUp border-red-200 bg-red-50 p-4"
              role="alert"
              aria-live="assertive"
            >
              <div className="flex items-center text-red-700">
                <HiOutlineExclamationCircle
                  className="mr-2 size-5 flex-shrink-0"
                  aria-hidden="true"
                />
                <span className="text-sm font-medium">{serverError}</span>
              </div>
            </Card>
          )}
        </div>
      </form>

      <div className="mt-8 border-t border-line pt-6">
        <div className="text-center">
          <p className="text-sm text-ink-muted">
            {t('alreadyHaveAccount')}{' '}
            {onSwitchMode ? (
              <button
                type="button"
                onClick={() => onSwitchMode(forwardedCallback)}
                className="-my-3 inline-flex min-h-11 min-w-11 items-center justify-center font-semibold text-brand-trust underline underline-offset-2 transition-colors hover:text-brand-trust-hover"
              >
                {t('signIn')}
              </button>
            ) : (
              <Link
                href={withAuthCallback(ROUTES.LOGIN, forwardedCallback)}
                className="font-semibold text-brand-trust underline underline-offset-2 transition-colors hover:text-brand-trust-hover"
              >
                {t('signIn')}
              </Link>
            )}
          </p>
        </div>
      </div>
    </div>
  );
}

function RegisterFormFallback() {
  return (
    <div className="space-y-4 py-6" aria-hidden="true">
      <div className="h-12 rounded-full bg-surface-warm" />
      <div className="h-12 rounded-full bg-surface-warm" />
      <div className="h-12 rounded-full bg-surface-warm" />
    </div>
  );
}

// Suspense boundary for useSearchParams, as in LoginForm. The auth layout is
// dynamic (it reads the session), so the fallback does not show in practice.
export function RegisterForm(props: RegisterFormProps) {
  return (
    <Suspense fallback={<RegisterFormFallback />}>
      <RegisterFormContent {...props} />
    </Suspense>
  );
}
