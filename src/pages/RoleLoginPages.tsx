import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Camera, Eye, EyeOff, Lock, Mail, ShieldCheck, Sparkles } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import BrandLogo from '../components/ui/BrandLogo';
import OtpVerification from '../components/auth/OtpVerification';
import { useAuth } from '../context/useAuth';
import { adminLogin } from '../services/adminProductService';
import { authService, AuthApiError, type RegistrationWidgetConfig } from '../services/authService';
import { googleLogin } from '../services/googleAuthService';
import { intendedPath } from '../utils/authNavigation';
import { getTokenExpiration } from '../utils/authExpiration';
import { pendingProductActionPath } from '../utils/pendingProductAction';
import { isValidEmailOrIndianPhone } from '../utils/authIdentifier';

const CUSTOMER_PROMO = 'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?auto=format&fit=crop&w=1400&q=80';
type GooglePromptNotification = {
  isNotDisplayed: () => boolean;
  isSkippedMoment: () => boolean;
  isDismissedMoment: () => boolean;
};
type GoogleCredentialResponse = { credential?: string };

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (options: {
            client_id: string;
            callback: (response: GoogleCredentialResponse) => void;
            auto_select: boolean;
          }) => void;
          prompt: (callback?: (notification: GooglePromptNotification) => void) => void;
        };
      };
    };
  }
}

type LoginVerification = {
  challengeId: string;
  verificationChannel: 'EMAIL' | 'SMS';
  identifier: string;
};
type LoginCredentials = { identifier: string; password: string };

function CustomerPortalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative min-h-screen overflow-hidden px-3 py-2 sm:px-4 lg:px-5 bg-[#f3efe8] text-[#1a221b]">
      <div className="mx-auto max-w-[1520px] overflow-hidden rounded-[34px] border border-[#dfe4d5] bg-[#f6f3ee] shadow-[0_32px_90px_rgba(17,24,39,0.12)]">
        <div className="grid min-h-[calc(100vh-1rem)] grid-cols-1 lg:grid-cols-[1.45fr_1fr]">
          <div className="relative block overflow-hidden bg-[var(--bg-secondary)] lg:block">
            <div className="relative h-[270px] overflow-hidden md:h-[320px] lg:h-full lg:min-h-[680px]">
              <img
                src={CUSTOMER_PROMO}
                alt="Premium eyewear lifestyle"
                className="absolute inset-0 h-full w-full object-cover object-center"
              />
              <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(244,239,232,0.74),rgba(244,239,232,0.42),rgba(244,239,232,0.18))]" />

              <div className="relative z-10 flex h-full flex-col justify-between p-4 sm:p-6 lg:p-6 xl:p-8">
                <div className="max-w-[180px] bg-transparent">
                  <BrandLogo compact />
                </div>

                <div className="max-w-[580px] pb-2">
                  <h1 className="max-w-[420px] text-[clamp(2.5rem,4vw,3.75rem)] font-semibold leading-[0.96] tracking-[-0.06em] text-[#17211a]">
                    Glasses that<br />
                    define your<br />
                    <span className="text-[var(--brand-green-dark)]">everyday style.</span>
                  </h1>

                  <p className="mt-3 max-w-md text-sm leading-6 text-[#2d4033] sm:text-base">
                    Curated frames, expert guidance and premium care designed around your look.
                  </p>

                  <div className="mt-5 flex flex-wrap items-center gap-3 md:gap-4">
                    { [
                      { icon: Sparkles, label: 'Premium\nFrames' },
                      { icon: Camera, label: 'Virtual\nTry-On' },
                      { icon: ShieldCheck, label: 'Free\nConsultation' },
                    ].map(({ icon: Icon, label }) => (
                      <div key={label} className="flex min-w-[92px] flex-col items-center gap-2 text-center text-[#17211a]">
                        <div className="flex h-11 w-11 items-center justify-center rounded-full border border-[#1d2a1d]/20 bg-[#f4faf0]/80 shadow-[0_10px_30px_rgba(0,0,0,0.06)]">
                          <Icon className="h-4 w-4 text-[#17211a]" />
                        </div>
                        <span className="whitespace-pre-line text-center text-[11px] font-medium leading-4">{label}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="relative flex items-center justify-center bg-[#f8f6f2] px-4 py-4 sm:px-6 lg:px-7">
            <div className="absolute -left-10 top-8 h-24 w-24 rounded-full bg-[#dfead1]/80 blur-2xl" />
            <div className="absolute -right-10 bottom-6 h-28 w-28 rounded-full bg-[#dfead1]/80 blur-2xl" />

            <div className="relative z-10 w-full max-w-[470px] rounded-[28px] border border-[#e0e7d8] bg-[#f9f8f5] p-4 shadow-[0_20px_50px_rgba(15,23,42,0.08)] sm:p-6">
              <div className="mb-5 flex items-center justify-center">
                <div className="max-w-[150px]">
                  <BrandLogo compact />
                </div>
              </div>

              <div className="mb-6 text-center">
                <p className="text-[10px] font-semibold uppercase tracking-[0.34em] text-[var(--brand-green-dark)]">WELCOME BACK</p>
                <h2 className="mt-3 text-[clamp(2rem,2.6vw,2.5rem)] font-semibold tracking-[-0.04em] text-[#1b251a]">Sign in to Dream Spex</h2>
                <p className="mt-2 text-sm text-[#536456]">Discover eyewear that fits your style.</p>
              </div>

              {children}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function AdminPortalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#efefeb] px-4 py-3 text-[#17211a] sm:px-6 lg:px-8">
      <div className="w-full max-w-[560px] rounded-[30px] border border-[#e4e8df] bg-[#f5f5f3] p-5 shadow-[0_28px_60px_rgba(15,23,42,0.08)] sm:p-6">
        <div className="mb-5 flex justify-center">
          <div className="max-w-[200px]">
            <BrandLogo compact />
          </div>
        </div>

        <div className="text-center">
          <p className="text-[10px] font-semibold uppercase tracking-[0.34em] text-[var(--brand-green-dark)]">ADMIN PORTAL</p>
          <h1 className="mt-4 text-[clamp(2.2rem,3vw,2.8rem)] font-semibold tracking-[-0.05em] text-[#1a221c]">Admin Login</h1>
          <p className="mt-2 text-sm text-[#58675d]">Sign in to access the administrative dashboard.</p>
        </div>

        <div className="mt-6">
          {children}
        </div>
      </div>
    </div>
  );
}

function FranchisePortalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#efefeb] px-4 py-3 text-[#17211a] sm:px-6 lg:px-8">
      <div className="w-full max-w-[560px] rounded-[30px] border border-[#e4e8df] bg-[#f5f5f3] p-5 shadow-[0_28px_60px_rgba(15,23,42,0.08)] sm:p-6">
        <div className="mb-5 flex justify-center">
          <div className="max-w-[200px]">
            <BrandLogo compact />
          </div>
        </div>

        <div className="text-center">
          <p className="text-[10px] font-semibold uppercase tracking-[0.34em] text-[var(--brand-green-dark)]">FRANCHISE ADMIN PORTAL</p>
          <h1 className="mt-4 text-[clamp(2.1rem,2.8vw,2.8rem)] font-semibold tracking-[-0.05em] text-[#1a221c]">Franchise Admin Login</h1>
          <p className="mt-2 text-sm text-[#58675d]">Sign in to manage your franchise store.</p>
        </div>

        <div className="mt-6">
          {children}
        </div>
      </div>
    </div>
  );
}

function RoleLoginForm({
  kind,
  onSubmit,
  registerState,
  onVerificationRequired,
  onGoogleSignIn,
  googleSignInLoading = false,
  googleSignInError = '',
}: {
  kind: 'customer' | 'franchise' | 'admin';
  onSubmit: (identifier: string, password: string) => void | Promise<void>;
  registerState?: unknown;
  onVerificationRequired?: (error: AuthApiError, identifier: string, password: string) => Promise<boolean>;
  onGoogleSignIn?: () => void;
  googleSignInLoading?: boolean;
  googleSignInError?: string;
}) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');

    if (!identifier.trim() || !password.trim()) {
      setError(kind === 'customer' ? 'Please enter an email or phone number and password.' : 'Please enter both email and password.');
      return;
    }
    if (kind === 'customer' && !isValidEmailOrIndianPhone(identifier)) {
      setError('Enter a valid email or 10-digit Indian mobile number.');
      return;
    }

    setLoading(true);
    try {
      await onSubmit(identifier.trim(), password.trim());
      if (rememberMe) {
        window.localStorage.setItem('dream-spex-remember-me', identifier.trim());
      } else {
        window.localStorage.removeItem('dream-spex-remember-me');
      }
    } catch (reason) {
      if (reason instanceof AuthApiError && reason.code === 'NEED_VERIFICATION'
          && onVerificationRequired
          && await onVerificationRequired(reason, identifier.trim(), password.trim())) {
        return;
      }
      setError(reason instanceof Error ? reason.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form className="space-y-4" onSubmit={handleSubmit} noValidate>
      <label className="block text-sm text-[var(--text-secondary)]">
        <span className="mb-2 inline-block">{kind === 'customer' ? 'Email or Phone Number' : 'Email'}</span>
        <div className="flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-4 py-3">
          <Mail className="h-4 w-4 text-[var(--brand-green-dark)]" />
          <input
            value={identifier}
            onChange={(event) => setIdentifier(event.target.value)}
            type={kind === 'customer' ? 'text' : 'email'}
            autoComplete="username"
            placeholder={kind === 'customer' ? 'Enter email or 10-digit mobile number' : 'Enter your email'}
            className="w-full bg-[var(--control-surface)] text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-secondary)]"
          />
        </div>
      </label>

      <label className="block text-sm text-[var(--text-secondary)]">
        <span className="mb-2 inline-block">Password</span>
        <div className="flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-4 py-3">
          <Lock className="h-4 w-4 text-[var(--brand-green-dark)]" />
          <input
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            placeholder="Enter your password"
            className="w-full bg-[var(--control-surface)] text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-secondary)]"
          />
          <button type="button" onClick={() => setShowPassword((current) => !current)} className="text-[var(--text-secondary)]" aria-label="Toggle password visibility">
            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
      </label>

      <div className="flex items-center justify-between gap-3 text-sm text-[var(--text-secondary)]">
        <label className="inline-flex items-center gap-2">
          <input type="checkbox" checked={rememberMe} onChange={() => setRememberMe((current) => !current)} className="h-4 w-4 accent-[var(--brand-green)]" />
          <span>Remember Me</span>
        </label>
        <Link to="/forgot-password" className="font-medium text-[var(--brand-green-dark)]">Forgot Password?</Link>
      </div>

      {error ? <p className="rounded-2xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-700">{error}</p> : null}
      <button type="submit" disabled={loading} className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[linear-gradient(135deg,#9ecf4d_0%,#7cae2e_100%)] px-5 py-3 text-base font-semibold text-[#172015] shadow-[0_18px_42px_rgba(131,188,58,0.28)] transition hover:-translate-y-0.5 hover:bg-[#90ca41] disabled:cursor-not-allowed disabled:opacity-75">
        {loading ? 'Logging in...' : 'Login'}
        {!loading ? <ArrowRight className="h-4 w-4" /> : null}
      </button>

      {kind === 'customer' && onGoogleSignIn ? <>
        <button
          type="button"
          onClick={onGoogleSignIn}
          disabled={googleSignInLoading}
          className="inline-flex w-full items-center justify-center gap-3 rounded-full border border-[#d1d5db] bg-white px-5 py-3 text-sm font-semibold text-[#30343b] shadow-sm transition hover:bg-[#f8f9fa] disabled:cursor-not-allowed disabled:opacity-70"
        >
          <svg aria-hidden="true" viewBox="0 0 48 48" className="h-5 w-5">
            <path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5.1h6.6c3.9-3.6 6.1-8.8 6.1-15Z" />
            <path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.9l-6.6-5.1c-1.8 1.2-4.1 2-6.9 2-5.3 0-9.8-3.6-11.4-8.4H5.8v5.3A20 20 0 0 0 24 44Z" />
            <path fill="#FBBC05" d="M12.6 27.6a12 12 0 0 1 0-7.2v-5.3H5.8a20 20 0 0 0 0 17.8l6.8-5.3Z" />
            <path fill="#EA4335" d="M24 12c3 0 5.7 1 7.8 3.1l5.8-5.8C34.1 6 29.5 4 24 4A20 20 0 0 0 5.8 15.1l6.8 5.3C14.2 15.6 18.7 12 24 12Z" />
          </svg>
          {googleSignInLoading ? 'Connecting to Google...' : 'Continue with Google'}
        </button>
        {googleSignInError ? <p role="alert" className="rounded-2xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-700">{googleSignInError}</p> : null}
      </> : null}

      <div className="flex items-center justify-between gap-3 pt-1 text-sm text-[var(--text-secondary)]">
        <Link to="/" className="font-medium text-[var(--text-secondary)]">Back to Dream Spex</Link>
        {kind === 'customer' ? <Link to="/register" state={registerState} className="font-medium text-[var(--brand-green-dark)]">Create account</Link> : null}
      </div>
    </form>
  );
}

export function CustomerLoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { setAuthenticated, isAuthenticated, role } = useAuth();
  const [googleSignInLoading, setGoogleSignInLoading] = useState(false);
  const [googleSignInError, setGoogleSignInError] = useState('');
  const [googleIdentityReady, setGoogleIdentityReady] = useState(false);
  const googleCredentialReceived = useRef(false);
  const googleCredentialHandler = useRef<(credential: string) => Promise<void>>(async () => undefined);
  const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim() ?? '';
  const [pendingVerification, setPendingVerification] = useState<LoginVerification | null>(null);
  const [pendingCredentials, setPendingCredentials] = useState<LoginCredentials | null>(null);
  const [widgetConfig, setWidgetConfig] = useState<RegistrationWidgetConfig | null>(null);
  const [widgetConfigLoading, setWidgetConfigLoading] = useState(false);
  const [verificationError, setVerificationError] = useState('');

  googleCredentialHandler.current = async (credential) => {
    setGoogleSignInLoading(true);
    setGoogleSignInError('');
    try {
      const login = await googleLogin(credential);
      setAuthenticated('CUSTOMER', {
        id: login.user.id,
        name: login.user.displayName,
        email: login.user.email ?? '',
        role: 'CUSTOMER',
        accessToken: login.accessToken,
        accessTokenExpiresAt: getTokenExpiration(login.accessToken) ?? Date.now() + login.expiresIn * 1000,
        refreshToken: login.refreshToken,
      });
      navigate(pendingProductActionPath() ?? intendedPath(location.state, '/'), { replace: true });
    } catch (reason) {
      setGoogleSignInError(reason instanceof Error ? reason.message : 'Google sign-in failed. Please try again.');
    } finally {
      setGoogleSignInLoading(false);
    }
  };

  useEffect(() => {
    if (!googleClientId) return undefined;
    let active = true;
    const initializeGoogleIdentity = () => {
      if (!active || !window.google?.accounts.id) return;
      window.google.accounts.id.initialize({
        client_id: googleClientId,
        auto_select: false,
        callback: (response) => {
          if (!response.credential) {
            setGoogleSignInError('Google did not return a sign-in credential. Please try again.');
            setGoogleSignInLoading(false);
            return;
          }
          googleCredentialReceived.current = true;
          void googleCredentialHandler.current(response.credential);
        },
      });
      setGoogleIdentityReady(true);
    };

    let script = document.querySelector<HTMLScriptElement>('script[src="https://accounts.google.com/gsi/client"]');
    const onScriptLoad = () => initializeGoogleIdentity();
    const onScriptError = () => {
      if (active) setGoogleSignInError('Google sign-in could not be loaded. Please try again later.');
    };
    if (window.google?.accounts.id) {
      initializeGoogleIdentity();
    } else {
      if (!script) {
        script = document.createElement('script');
        script.src = 'https://accounts.google.com/gsi/client';
        script.async = true;
        script.defer = true;
        document.head.appendChild(script);
      }
      script.addEventListener('load', onScriptLoad);
      script.addEventListener('error', onScriptError);
    }

    return () => {
      active = false;
      script?.removeEventListener('load', onScriptLoad);
      script?.removeEventListener('error', onScriptError);
    };
  }, [googleClientId]);

  const beginGoogleSignIn = () => {
    setGoogleSignInError('');
    if (!googleClientId) {
      setGoogleSignInError('Google sign-in is not configured. Please use email or phone login.');
      return;
    }
    if (!googleIdentityReady || !window.google?.accounts.id) {
      setGoogleSignInError('Google sign-in is still loading. Please try again shortly.');
      return;
    }
    googleCredentialReceived.current = false;
    setGoogleSignInLoading(true);
    try {
      window.google.accounts.id.prompt((notification) => {
        if (googleCredentialReceived.current) return;
        if (notification.isNotDisplayed()) {
          setGoogleSignInError('Google sign-in could not be displayed. Please try again or use email/phone login.');
          setGoogleSignInLoading(false);
        } else if (notification.isSkippedMoment() || notification.isDismissedMoment()) {
          setGoogleSignInError('Google sign-in was cancelled. You can try again or use email/phone login.');
          setGoogleSignInLoading(false);
        }
      });
    } catch (reason) {
      setGoogleSignInError(reason instanceof Error ? reason.message : 'Google sign-in could not be started. Please try again.');
      setGoogleSignInLoading(false);
    }
  };

  const beginVerification = async (error: AuthApiError, identifier: string, password: string) => {
    const details = error.details;
    const challengeId = details?.challengeId;
    const channel = details?.verificationChannel;
    const challengeIdentifier = details?.identifier;
    if (typeof challengeId !== 'string' || typeof challengeIdentifier !== 'string'
        || (channel !== 'EMAIL' && channel !== 'SMS')) {
      return false;
    }
    setPendingVerification({
      challengeId,
      verificationChannel: channel,
      identifier: challengeIdentifier,
    });
    setPendingCredentials({ identifier, password });
    setVerificationError('');
    setWidgetConfig(null);
    if (channel === 'SMS') {
      setWidgetConfigLoading(true);
      try {
        setWidgetConfig(await authService.registrationWidgetConfig());
      } catch (reason) {
        setVerificationError(reason instanceof Error ? reason.message : 'Mobile verification is unavailable.');
      } finally {
        setWidgetConfigLoading(false);
      }
    }
    return true;
  };

  const completeVerifiedLogin = async () => {
    if (!pendingCredentials) {
      throw new Error('Please sign in again to continue.');
    }
    const login = await authService.login(pendingCredentials);
    setAuthenticated('CUSTOMER', {
      id: login.user.id,
      name: login.user.displayName,
      email: login.user.email ?? pendingCredentials.identifier,
      role: 'CUSTOMER',
      accessToken: login.accessToken,
      accessTokenExpiresAt: getTokenExpiration(login.accessToken) ?? Date.now() + login.expiresIn * 1000,
      refreshToken: login.refreshToken,
    });
    navigate(pendingProductActionPath() ?? intendedPath(location.state, '/'), { replace: true });
  };

  useEffect(() => {
    if (isAuthenticated && role === 'CUSTOMER') {
      navigate('/', { replace: true });
    }
  }, [isAuthenticated, navigate, role]);

  if (pendingVerification) {
    if (pendingVerification.verificationChannel === 'SMS' && !widgetConfig) {
      return <CustomerPortalLayout>
        <div className="space-y-4 text-center">
          <p role={verificationError ? 'alert' : 'status'} className="text-sm text-[var(--text-secondary)]">
            {verificationError || (widgetConfigLoading ? 'Loading mobile verification...' : 'Mobile verification is unavailable.')}
          </p>
          <button type="button" onClick={() => setPendingVerification(null)}
            className="font-medium text-[var(--brand-green-dark)]">Back to sign in</button>
        </div>
      </CustomerPortalLayout>;
    }
    const maskedIdentifier = pendingVerification.identifier.includes('@')
      ? `${pendingVerification.identifier[0]}****${pendingVerification.identifier.slice(pendingVerification.identifier.indexOf('@'))}`
      : `******${pendingVerification.identifier.replace(/\D/g, '').slice(-4)}`;
    const updateChallengeId = (challengeId: string) => {
      setPendingVerification((current) => current ? { ...current, challengeId } : current);
    };
    return <CustomerPortalLayout>
      <OtpVerification
        identifier={maskedIdentifier}
        onBack={() => {
          setPendingVerification(null);
          setPendingCredentials(null);
        }}
        onVerified={async (otp) => {
          await authService.verifyOtp(pendingVerification.challengeId, otp);
          await completeVerifiedLogin();
        }}
        onResend={async () => {
          const response = await authService.resendOtp(pendingVerification.challengeId);
          if (!response.accepted || !response.challengeId) {
            throw new Error('We could not resend the code. Please try again.');
          }
          updateChallengeId(response.challengeId);
        }}
        msg91Widget={pendingVerification.verificationChannel === 'SMS' && widgetConfig ? {
          challengeId: pendingVerification.challengeId,
          config: widgetConfig,
          phoneNumber: pendingVerification.identifier,
          onVerified: async (accessToken) => {
            await authService.verifyWidgetAccessToken(pendingVerification.challengeId, accessToken);
            await completeVerifiedLogin();
          },
          onSent: async (requestId, sentChallengeId) => {
            const response = await authService.registrationWidgetSent(sentChallengeId, requestId);
            if (!response.accepted) throw new Error('We could not start mobile verification. Please try again.');
          },
          onResendPermit: async () => {
            const response = await authService.resendWidgetOtp(pendingVerification.challengeId);
            if (!response.accepted || !response.challengeId) {
              throw new Error('Please wait before requesting another verification code.');
            }
            updateChallengeId(response.challengeId);
            return response.challengeId;
          },
        } : undefined}
      />
    </CustomerPortalLayout>;
  }

  return (
    <CustomerPortalLayout>
      <RoleLoginForm
        kind="customer"
        registerState={location.state}
        onGoogleSignIn={beginGoogleSignIn}
        googleSignInLoading={googleSignInLoading}
        googleSignInError={googleSignInError}
        onSubmit={async (email, password) => {
          const login = await authService.login({ identifier: email, password });
          setAuthenticated('CUSTOMER', {
            id: login.user.id,
            name: login.user.displayName,
            email: login.user.email ?? email,
            role: 'CUSTOMER',
            accessToken: login.accessToken,
            accessTokenExpiresAt: getTokenExpiration(login.accessToken) ?? Date.now() + login.expiresIn * 1000,
            refreshToken: login.refreshToken,
          });
          navigate(pendingProductActionPath() ?? intendedPath(location.state, '/'), { replace: true });
        }}
        onVerificationRequired={beginVerification}
      />
    </CustomerPortalLayout>
  );
}

export function FranchiseLoginPage() {
  const navigate = useNavigate();
  const { setAuthenticated, isAuthenticated, role } = useAuth();

  useEffect(() => {
    if (isAuthenticated && role === 'FRANCHISE_ADMIN') {
      navigate('/franchise/dashboard', { replace: true });
    }
  }, [isAuthenticated, navigate, role]);

  return (
    <FranchisePortalLayout>
      <RoleLoginForm
        kind="franchise"
        onSubmit={async (email, password) => {
          const login = await authService.franchiseLogin({ identifier: email, password });
          setAuthenticated('FRANCHISE_ADMIN', {
            id: login.user.id,
            name: login.user.displayName,
            email: login.user.email ?? email,
            role: 'FRANCHISE_ADMIN',
            franchiseId: undefined,
            franchiseName: undefined,
            accessToken: login.accessToken,
            accessTokenExpiresAt: getTokenExpiration(login.accessToken) ?? Date.now() + login.expiresIn * 1000,
            refreshToken: login.refreshToken,
          });
          navigate('/franchise/dashboard', { replace: true });
        }}
      />
    </FranchisePortalLayout>
  );
}

export function AdminLoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { setAuthenticated, isAuthenticated, role } = useAuth();

  useEffect(() => {
    if (isAuthenticated && role === 'SUPER_ADMIN') {
      navigate('/admin/dashboard', { replace: true });
    }
  }, [isAuthenticated, navigate, role]);

  return (
    <AdminPortalLayout>
      <RoleLoginForm
        kind="admin"
        onSubmit={async (email, password) => {
          const login = await adminLogin(email, password);
          setAuthenticated('SUPER_ADMIN', {
            id: login.user.id,
            name: login.user.displayName,
            email: login.user.email ?? email,
            role: 'SUPER_ADMIN',
            accessToken: login.accessToken,
            accessTokenExpiresAt: getTokenExpiration(login.accessToken) ?? Date.now() + login.expiresIn * 1000,
            refreshToken: login.refreshToken,
          });
          navigate(intendedPath(location.state, '/admin/dashboard'), { replace: true });
        }}
      />
    </AdminPortalLayout>
  );
}

export function DemoAccessBadge() {
  return (
    <div className="flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-2 text-xs font-medium text-[var(--brand-green-dark)]">
      <ShieldCheck className="h-4 w-4" />
      DEMO ACCOUNT
    </div>
  );
}
