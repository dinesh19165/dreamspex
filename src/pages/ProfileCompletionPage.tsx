import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { CalendarDays, CheckCircle2, LoaderCircle, Mail, Phone, ShieldCheck, UserRound } from 'lucide-react';
import BrandLogo from '../components/ui/BrandLogo';
import { useAuth } from '../context/useAuth';
import { profileService, type CustomerProfile } from '../services/profileService';
import { formatPhoneInput, phoneCountries, phoneInputFromSavedPhone } from '../utils/customerAddressPhone';
import { intendedPath } from '../utils/authNavigation';
import { pendingProductActionPath } from '../utils/pendingProductAction';

function routerLocation(path: string) {
  const parsed = new URL(path, window.location.origin);
  return { pathname: parsed.pathname, search: parsed.search, hash: parsed.hash };
}

export default function ProfileCompletionPage() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [fullName, setFullName] = useState('');
  const [countryCode, setCountryCode] = useState('IN');
  const [mobileNumber, setMobileNumber] = useState('');
  const [gender, setGender] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const formattedPhone = useMemo(
    () => formatPhoneInput(mobileNumber, countryCode)?.phone ?? '',
    [countryCode, mobileNumber],
  );
  const targetPath = useMemo(() => {
    const intended = intendedPath(location.state, '/');
    const destination = intended.startsWith('/complete-profile')
      || intended.startsWith('/login') || intended.startsWith('/register') ? '/' : intended;
    return routerLocation(pendingProductActionPath() ?? destination);
  }, [location.state]);

  useEffect(() => {
    if (!user?.accessToken) {
      setProfileLoading(false);
      return;
    }
    let active = true;
    setProfileLoading(true);
    setError('');
    profileService.get(user.accessToken).then((value) => {
      if (!active) return;
      setProfile(value);
      setFullName(value.displayName ?? '');
      setGender(value.gender ?? '');
      setDateOfBirth(value.dateOfBirth ?? '');
      const savedPhone = phoneInputFromSavedPhone(value.phone);
      setCountryCode(savedPhone.countryCode);
      setMobileNumber(savedPhone.phone);
      if (!value.profileCompletionRequired) {
        navigate(targetPath, { replace: true });
      }
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Unable to load your profile.');
    }).finally(() => {
      if (active) setProfileLoading(false);
    });
    return () => { active = false; };
  }, [navigate, reloadKey, targetPath, user?.accessToken]);

  const saveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user?.accessToken) {
      setError('Sign in to continue.');
      return;
    }
    if (fullName.trim().length < 2) {
      setError('Enter your full name to continue.');
      return;
    }
    if (!formattedPhone) {
      setError('Enter a valid mobile number for the selected country.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      await saveProfileDetails();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to save your profile.');
    } finally {
      setSaving(false);
    }
  };

  const saveProfileDetails = async () => {
    if (!user?.accessToken) throw new Error('Your session has expired. Sign in with Google again.');
    const [firstName, ...lastParts] = fullName.trim().split(/\s+/);
    const updated = await profileService.update(user.accessToken, {
      displayName: fullName.trim(),
      firstName,
      lastName: lastParts.join(' ') || '',
      phone: formattedPhone,
      ...(gender ? { gender } : {}),
      ...(dateOfBirth ? { dateOfBirth } : {}),
    });
    setProfile(updated);
    if (updated.profileCompletionRequired) {
      throw new Error('Add your mobile number before continuing.');
    }
    navigate(targetPath, { replace: true });
  };

  if (!user?.accessToken) {
    return <main className="flex min-h-screen items-center justify-center bg-[#f7f8f4] p-5">
      <section className="w-full max-w-md rounded-3xl border border-[var(--border-subtle)] bg-white p-7 text-center shadow-lg">
        <div className="mx-auto mb-5 max-w-[150px]"><BrandLogo compact /></div>
        <h1 className="text-2xl font-semibold text-[var(--text-primary)]">Complete Your Profile</h1>
        <p className="mt-2 text-sm text-[var(--text-secondary)]">Sign in to add your mobile number and continue.</p>
        <Link to="/login" state={{ from: location }} className="mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-full bg-[var(--brand-green)] px-5 font-semibold text-white hover:bg-[var(--brand-green-dark)]">
          Sign in to continue
        </Link>
      </section>
    </main>;
  }

  return <main className="min-h-screen bg-[linear-gradient(180deg,#f7f8f4_0%,#eef3e8_100%)] px-4 py-6 sm:grid sm:place-items-center sm:py-12">
    <section className="mx-auto w-full max-w-2xl overflow-hidden rounded-[30px] border border-[#dfe8d7] bg-white shadow-[0_24px_70px_rgba(27,52,31,0.12)]">
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-4 sm:px-8">
        <Link to="/" aria-label="DreamSpex home" className="block max-w-[135px]"><BrandLogo compact /></Link>
        <span className="inline-flex items-center gap-2 rounded-full bg-[#f0f6e8] px-3 py-1.5 text-xs font-semibold text-[var(--brand-green-dark)]">
          <ShieldCheck className="h-4 w-4" /> Account security
        </span>
      </div>
      <div className="p-5 sm:p-8">
        {profileLoading ? <div className="flex min-h-64 items-center justify-center gap-3 text-sm text-[var(--text-secondary)]">
          <LoaderCircle className="h-5 w-5 animate-spin" /> Loading your profile…
        </div> : error && !profile ? <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">
          <p role="alert">{error}</p>
          <button type="button" onClick={() => setReloadKey((key) => key + 1)} className="mt-4 font-semibold underline">Try again</button>
        </div> : <form onSubmit={(event) => void saveProfile(event)} className="space-y-5">
          <div className="text-center sm:text-left">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--brand-green-dark)]">One quick step</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#18331f]">Complete Your Profile</h1>
            <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-[var(--text-secondary)] sm:mx-0">
              Just one more step! Add your mobile number to enjoy a seamless DreamSpex shopping experience.
            </p>
          </div>

          <label className="block text-sm font-medium text-[var(--text-secondary)]">
            Full Name
            <span className="mt-1.5 flex min-h-12 items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[#fbfcfa] px-3">
              <UserRound className="h-4 w-4 shrink-0 text-[var(--brand-green-dark)]" />
              <input required minLength={2} maxLength={160} autoComplete="name" value={fullName}
                onChange={(event) => setFullName(event.target.value)} className="min-w-0 flex-1 bg-transparent text-[var(--text-primary)] outline-none" />
            </span>
          </label>

          <label className="block text-sm font-medium text-[var(--text-secondary)]">
            Email Address
            <span className="mt-1.5 flex min-h-12 items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[#f2f4f1] px-3">
              <Mail className="h-4 w-4 shrink-0 text-[var(--brand-green-dark)]" />
              <input readOnly value={profile?.email ?? user.email} className="min-w-0 flex-1 bg-transparent text-[var(--text-primary)] outline-none" />
              <span className="text-xs text-emerald-700">Verified</span>
            </span>
          </label>

          <div>
            <label htmlFor="profile-phone" className="block text-sm font-medium text-[var(--text-secondary)]">Registered Mobile Number</label>
            <div className="mt-1.5 grid grid-cols-[minmax(102px,0.38fr)_minmax(0,1fr)] gap-2">
              <select aria-label="Country calling code" value={countryCode}
                onChange={(event) => setCountryCode(event.target.value)}
                className="min-h-12 min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[#fbfcfa] px-2 text-sm text-[var(--text-primary)]">
                {phoneCountries.map((country) => <option key={country.code} value={country.code}>+{country.callingCode} {country.code}</option>)}
              </select>
              <span className="flex min-h-12 min-w-0 items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[#fbfcfa] px-3">
                <Phone className="h-4 w-4 shrink-0 text-[var(--brand-green-dark)]" />
                <input id="profile-phone" required type="tel" inputMode="tel" autoComplete="tel-national"
                  value={mobileNumber} onChange={(event) => setMobileNumber(event.target.value)}
                  className="min-w-0 flex-1 bg-transparent text-[var(--text-primary)] outline-none" placeholder="Mobile number" />
              </span>
            </div>
            <p className="mt-1.5 text-xs text-[var(--text-secondary)]">This number is saved to your account and stays separate from your delivery contact number.</p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-medium text-[var(--text-secondary)]">
              Gender <span className="font-normal">(optional)</span>
              <select value={gender} onChange={(event) => setGender(event.target.value)}
                className="mt-1.5 min-h-12 w-full rounded-xl border border-[var(--border-subtle)] bg-[#fbfcfa] px-3 text-[var(--text-primary)]">
                <option value="">Prefer not to say</option><option value="FEMALE">Female</option><option value="MALE">Male</option><option value="OTHER">Other</option>
              </select>
            </label>
            <label className="block text-sm font-medium text-[var(--text-secondary)]">
              Date of Birth <span className="font-normal">(optional)</span>
              <span className="mt-1.5 flex min-h-12 items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[#fbfcfa] px-3">
                <CalendarDays className="h-4 w-4 shrink-0 text-[var(--brand-green-dark)]" />
                <input type="date" max={new Date().toISOString().slice(0, 10)} value={dateOfBirth}
                  onChange={(event) => setDateOfBirth(event.target.value)} className="min-w-0 flex-1 bg-transparent text-[var(--text-primary)] outline-none" />
              </span>
            </label>
          </div>

          {error ? <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p> : null}
          <button type="submit" disabled={saving || !formattedPhone}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[var(--brand-green)] px-5 font-semibold text-white shadow-md transition hover:bg-[var(--brand-green-dark)] disabled:cursor-not-allowed disabled:opacity-60">
            {saving ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
            {saving ? 'Saving profile…' : 'Save and Continue'}
          </button>
        </form>}
      </div>
    </section>
  </main>;
}
