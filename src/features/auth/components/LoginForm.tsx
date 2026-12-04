'use client';

import { Suspense, useEffect, useState, useSyncExternalStore } from 'react';
import { signIn, type SignInResponse } from 'next-auth/react';
import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { Link } from '@/i18n/navigation';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';

import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Card } from '@/components/ui/Card';
import {
  HiOutlineMail,
  HiOutlineLockClosed,
  HiOutlineExclamationCircle,
  HiOutlineEye,
  HiOutlineEyeOff,
} from 'react-icons/hi';
import { GoogleAuthButton } from '@/features/auth/components/GoogleAuthButton';
import { loginSchema, type LoginInput } from '@/lib/validation/auth';
import { resolveAuthCallback, withAuthCallback } from '@/lib/routing/auth-callback';
import { ROUTES } from '@/shared/constants/routes';
import { useApiErrorMessage } from '@/lib/api/use-api-error';
import { replaceBrowserLocation } from '@/lib/routing/browser-navigation';
import { markAnalyticsGoogleAuthPending, markAnalyticsLoginPending } from '@/lib/analytics/client';

interface LoginFormProps {
  locale: string;
  googleEnabled?: boolean;
  onSwitchMode?: () => void;
}

/**
 * Auth.js failures the shared API error layer has copy for (RIN-756): a throttled sign-in
 * arrives as the `rate_limit_exceeded` CredentialsSignin code, a server failure as
 * `Configuration` or a 5xx. Null keeps the form's own `loginFailed` copy.
 */
function signInFailureForApiLayer(
  code: string | null | undefined,
  result: SignInResponse,
): { code?: string; status: number } | null {
  if (code === 'rate_limit_exceeded') return { code, status: 429 };
  if (result.status >= 500) return { status: result.status };
  if (result.error === 'Configuration') return { status: 500 };
  return null;
}

type ErrorState = {
  message: string;
  code?: string;
};

function subscribeToClientHydration() {
  return () => {};
}

function LoginFormContent({ locale, googleEnabled, onSwitchMode }: LoginFormProps) {
  const t = useTranslations('auth');
  const apiErrorMessage = useApiErrorMessage();
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<ErrorState | null>(null);
  const [retrySeconds, setRetrySeconds] = useState(0);
  const [navigationPending, setNavigationPending] = useState(false);
  const hydrated = useSyncExternalStore(
    subscribeToClientHydration,
    () => true,
    () => false,
  );
  const searchParams = useSearchParams();
  const get = searchParams.get.bind(searchParams);
  const sessionReplacedError: ErrorState | null =
    get('reason') === 'session_replaced'
      ? { code: 'session_replaced', message: t('sessionReplaced') }
      : null;

  const form = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    mode: 'onTouched',
    defaultValues: { email: '', password: '' },
  });
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = form;

  // Browser URL for NextAuth full-document redirects (locale-prefixed with always).
  const { browserUrl: callbackUrl } = resolveAuthCallback(get('callbackUrl'), locale);

  const startRetryCountdown = (seconds: number) => {
    setRetrySeconds(seconds);
  };

  useEffect(() => {
    if (retrySeconds <= 0) return;
    const intervalId = setInterval(() => {
      setRetrySeconds((prev) => Math.max(0, prev - 1));
    }, 1000);

    return () => clearInterval(intervalId);
  }, [retrySeconds]);

  const onSubmit = handleSubmit(async (values) => {
    // isSubmitting / navigationPending already gate the button; no render-time ref lock.
    if (retrySeconds > 0 || navigationPending) return;
    setServerError(null);

    try {
      const result = await signIn('credentials', {
        email: values.email,
        password: values.password,
        redirect: false,
        callbackUrl,
        // Stored once on an account with no locale yet, for its emails (RIN-1263).
        locale,
      });

      const code = result?.code ?? result?.error;
      if (result?.error || result?.code) {
        if (code === 'account_locked') {
          startRetryCountdown(15 * 60);
          setServerError({ code, message: t('accountLocked') });
        } else if (code === 'email_not_verified') {
          setServerError({ code, message: t('emailNotVerified') });
        } else if (code === 'invalid_credentials' || code === 'CredentialsSignin') {
          setServerError({ code: 'invalid_credentials', message: t('invalidEmailPassword') });
        } else {
          const failure = signInFailureForApiLayer(code, result);
          setServerError({
            ...(code ? { code } : {}),
            message: failure ? apiErrorMessage(failure) : t('loginFailed'),
          });
        }
        return;
      }
      // Full page replace — deterministic, avoids SPA race with next-intl router.
      if (result?.ok && result.url) {
        markAnalyticsLoginPending('credentials', locale);
        setNavigationPending(true);
        replaceBrowserLocation(result.url);
        return;
      }
      setServerError({ code: 'unknown', message: t('loginFailed') });
    } catch (caught) {
      console.error('Login exception:', caught);
      setServerError({ code: 'network', message: t('loginError') });
    }
  });

  const submitPending = isSubmitting || navigationPending;
  const submitDisabled = submitPending || retrySeconds > 0;
  const controlsDisabled = !hydrated || submitPending;
  const lockoutCountdownLabel =
    retrySeconds > 0
      ? `${Math.floor(retrySeconds / 60)
          .toString()
          .padStart(2, '0')}:${(retrySeconds % 60).toString().padStart(2, '0')}`
      : '';
  const emailValue = useWatch({ control: form.control, name: 'email' }) ?? '';
  const displayedError = serverError ?? sessionReplacedError;
  const errorNotice = displayedError && (
    <Card
      variant="bordered"
      className="border-red-200 bg-red-50 p-4 animate-fadeInUp"
      role="alert"
      aria-live="assertive"
    >
      <div className="flex items-start text-red-700">
        <HiOutlineExclamationCircle
          className="size-5 mr-2 mt-0.5 flex-shrink-0"
          aria-hidden="true"
        />
        <div className="text-sm">
          {/* eslint-disable-next-line no-restricted-syntax -- serverError holds t() / useApiErrorMessage copy, never server text (RIN-756) */}
          <p className="font-medium">{displayedError.message}</p>
          {displayedError.code === 'account_locked' && retrySeconds > 0 && (
            <p className="mt-1 text-red-600">
              {t('tryAgainIn')} <span className="font-mono">{lockoutCountdownLabel}</span>
            </p>
          )}
          {displayedError.code === 'email_not_verified' && (
            <p className="mt-2">
              <span>{t('emailNotVerifiedResendHint')} </span>
              <Link
                href={`/check-email?email=${encodeURIComponent(emailValue.trim().toLowerCase())}`}
                className="font-semibold text-red-700 underline hover:text-red-800"
              >
                {t('resendVerificationInline')}
              </Link>
              <span>.</span>
            </p>
          )}
        </div>
      </div>
    </Card>
  );

  return (
    <div>
      {googleEnabled && (
        <GoogleAuthButton
          callbackUrl={callbackUrl}
          disabled={controlsDisabled}
          onBeforeSignIn={() => markAnalyticsGoogleAuthPending(locale)}
        />
      )}
      <form className="space-y-6" onSubmit={onSubmit} noValidate>
        {!serverError && errorNotice}

        <fieldset
          disabled={controlsDisabled}
          className={submitPending ? 'space-y-6 opacity-60' : 'space-y-6'}
        >
          <div>
            <Input
              label={t('emailAddress')}
              id="email"
              type="email"
              inputSize="lg"
              className="rounded-full"
              autoComplete="email"
              required
              placeholder={t('enterEmail')}
              icon={<HiOutlineMail className="size-5" />}
              aria-invalid={errors.email ? true : undefined}
              aria-describedby={errors.email ? 'email-error' : undefined}
              {...register('email')}
            />
            {errors.email && (
              <p id="email-error" className="mt-2 text-xs text-red-600">
                {t('invalidEmailFormat')}
              </p>
            )}
          </div>

          <div>
            <div className="relative">
              <Input
                label={t('password')}
                id="password"
                type={showPassword ? 'text' : 'password'}
                inputSize="lg"
                className="rounded-full pr-14"
                autoComplete="current-password"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                required
                placeholder={t('enterPassword')}
                icon={<HiOutlineLockClosed className="size-5" />}
                aria-invalid={errors.password ? true : undefined}
                aria-describedby={errors.password ? 'password-error' : undefined}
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
            <div className="flex flex-wrap items-start gap-x-3">
              {errors.password && (
                <p id="password-error" className="mt-2 text-xs text-red-600">
                  {t('passwordRequired')}
                </p>
              )}
              {/* The lower part of the hit area uses the existing gap before submit. */}
              <Link
                href="/forgot-password"
                className="-mb-5 ml-auto mt-2 inline-flex min-h-11 items-start pt-0.5 text-sm font-semibold text-ink underline underline-offset-2 hover:text-accent-ink"
              >
                {t('forgotPassword')}
              </Link>
            </div>
          </div>
        </fieldset>

        <div className="pt-2">
          <Button
            type="submit"
            loading={submitPending}
            disabled={!hydrated || submitDisabled}
            aria-busy={submitPending}
            aria-label={submitPending ? t('signingIn') : undefined}
            size="lg"
            className="w-full rounded-full border-0 bg-landing-action font-system text-[19px] font-bold text-white shadow-sm transition-[filter] hover:transform-none hover:brightness-95"
          >
            {submitPending ? t('signingIn') : t('signInButton')}
          </Button>
        </div>
        {serverError && errorNotice}
      </form>

      <div className="mt-8 border-t border-line pt-6">
        <div className="text-center">
          <p className="text-sm text-ink-muted">
            {t('dontHaveAccount')}{' '}
            {onSwitchMode ? (
              <button
                type="button"
                onClick={onSwitchMode}
                className="font-semibold text-ink underline underline-offset-2 transition-colors hover:text-accent-ink"
              >
                {t('createAccount')}
              </button>
            ) : (
              <Link
                href={withAuthCallback(ROUTES.REGISTER, get('callbackUrl'))}
                className="font-semibold text-ink underline underline-offset-2 transition-colors hover:text-accent-ink"
              >
                {t('createAccount')}
              </Link>
            )}
          </p>
        </div>
      </div>
    </div>
  );
}

function LoginFormFallback() {
  return (
    <div>
      <div className="space-y-4 py-6" aria-hidden="true">
        <div className="h-12 rounded-full bg-surface-warm" />
        <div className="h-12 rounded-full bg-surface-warm" />
        <div className="h-12 rounded-full bg-surface-warm" />
      </div>
    </div>
  );
}

export function LoginForm({ locale, googleEnabled = false }: LoginFormProps) {
  return (
    <Suspense fallback={<LoginFormFallback />}>
      <LoginFormContent locale={locale} googleEnabled={googleEnabled} />
    </Suspense>
  );
}
