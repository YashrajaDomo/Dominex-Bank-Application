import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Activity, ArrowRight, Fingerprint, Lock, ShieldCheck, Sparkles } from 'lucide-react';
import Logo, { LogoMark } from '../components/Logo';
import Button from '../components/ui/Button';
import { Input } from '../components/ui/Field';
import { ThemeToggle } from '../components/layout/TopBar';
import { useAuth } from '../context/AuthContext';
import { isEmail } from '../lib/validation';

const TRUST = [
  { icon: ShieldCheck, title: 'Bank-grade security', text: 'Encrypted sessions and tokenised access on every request.' },
  { icon: Fingerprint, title: 'Privacy by design', text: 'Personal data is masked before it ever reaches our AI.' },
  { icon: Sparkles, title: 'An assistant that cites sources', text: 'Answers grounded in our published policies — never guesses.' },
];

function validate(mode, f) {
  const e = {};
  if (mode === 'register' && f.fullName.trim().length < 2) e.fullName = 'Enter your full name';
  if (!isEmail(f.email)) e.email = 'Enter a valid email address';
  if (!f.password) e.password = 'Enter your password';
  else if (mode === 'register' && f.password.length < 8) e.password = 'Use at least 8 characters';
  if (mode === 'register' && f.confirm !== f.password) e.confirm = 'Passwords do not match';
  return e;
}

function strength(pw) {
  let s = 0;
  if (pw.length >= 8) s++;
  if (pw.length >= 12) s++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw)) s++;
  return Math.min(4, s);
}
const STRENGTH = ['Too short', 'Weak', 'Fair', 'Good', 'Strong'];
const STRENGTH_COLOR = ['bg-red-400', 'bg-red-400', 'bg-amber-400', 'bg-brand-400', 'bg-brand-500'];

export default function AuthPage({ mode }) {
  const isRegister = mode === 'register';
  const { login, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ fullName: '', email: '', password: '', confirm: '' });
  const [touched, setTouched] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [serverError, setServerError] = useState(null);

  const errors = validate(mode, form);
  const show = (k) => ((touched[k] || submitted) && errors[k]) || undefined;
  const set = (k) => (e) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setServerError(null);
  };
  const blur = (k) => () => setTouched((t) => ({ ...t, [k]: true }));

  const onSubmit = async (e) => {
    e.preventDefault();
    setSubmitted(true);
    if (Object.keys(errors).length) return;
    setLoading(true);
    setServerError(null);
    try {
      if (isRegister) await register(form.fullName.trim(), form.email.trim(), form.password);
      else await login(form.email.trim(), form.password);
      navigate(location.state?.from && location.state.from !== '/signin' ? location.state.from : '/', { replace: true });
    } catch (err) {
      setServerError(err);
      setLoading(false);
    }
  };

  const pwStrength = strength(form.password);

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      {/* Brand panel */}
      <aside className="surface-hero grain relative hidden overflow-hidden p-12 text-white lg:flex lg:flex-col xl:p-16">
        <svg className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.05]" aria-hidden>
          <defs>
            <pattern id="grid" width="32" height="32" patternUnits="userSpaceOnUse">
              <path d="M32 0H0V32" fill="none" stroke="white" strokeWidth="0.6" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#grid)" />
        </svg>
        <div className="relative">
          <Logo inverted />
        </div>
        <div className="stagger relative my-auto max-w-md">
          <LogoMark className="mb-10 h-16 w-16 drop-shadow-2xl" />
          <h1 className="font-display text-5xl font-medium leading-[1.05]">
            Banking that puts you <em className="font-display italic text-gold-300">in command</em>.
          </h1>
          <p className="mt-5 text-base leading-relaxed text-ink-300">
            Accounts, instant transfers and a policy-aware assistant — all in one calm, considered place.
          </p>
          <div className="hairline-gold mt-10" aria-hidden />
          <ul className="mt-10 space-y-6">
            {TRUST.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/[0.06] ring-1 ring-white/10 backdrop-blur-sm">
                  <Icon className="h-5 w-5 text-gold-300" aria-hidden />
                </span>
                <div>
                  <p className="font-medium">{title}</p>
                  <p className="text-sm text-ink-400">{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-ink-500">© {new Date().getFullYear()} Dominex Bank. A demonstration banking experience.</p>
      </aside>

      {/* Form panel */}
      <main className="flex flex-col px-5 py-6 sm:px-10">
        <div className="flex items-center justify-between">
          <div className="lg:invisible">
            <Logo size="h-8 w-8" />
          </div>
          <ThemeToggle />
        </div>
        <div key={mode} className="mx-auto flex w-full max-w-sm flex-1 animate-page-in flex-col justify-center py-10">
          <p className="eyebrow mb-3 text-gold-600 dark:text-gold-400">{isRegister ? 'New customer' : 'Secure sign-in'}</p>
          <h2 className="font-display text-[34px] font-medium leading-tight text-ink-900 dark:text-white">
            {isRegister ? 'Open your Dominex account' : 'Welcome back'}
          </h2>
          <p className="mt-2 text-[15px] text-ink-500 dark:text-ink-400">
            {isRegister ? 'It takes about two minutes. No paperwork.' : 'Sign in to manage your money.'}
          </p>

          {location.state?.expired && !serverError && (
            <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200" role="status">
              Your session has ended. Please sign in again.
            </div>
          )}
          {serverError && (
            <div className="mt-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300" role="alert">
              <p className="font-medium">{serverError.message}</p>
              {serverError.correlationId && <p className="mt-1 font-mono text-[11px] opacity-70">Ref: {serverError.correlationId}</p>}
            </div>
          )}

          <form onSubmit={onSubmit} noValidate className="mt-6 space-y-4">
            {isRegister && (
              <Input label="Full name" autoComplete="name" value={form.fullName} onChange={set('fullName')} onBlur={blur('fullName')} error={show('fullName')} placeholder="Ananya Sharma" />
            )}
            <Input label="Email" type="email" autoComplete="email" value={form.email} onChange={set('email')} onBlur={blur('email')} error={show('email')} placeholder="you@example.com" />
            <div>
              <Input
                label="Password"
                type="password"
                autoComplete={isRegister ? 'new-password' : 'current-password'}
                value={form.password}
                onChange={set('password')}
                onBlur={blur('password')}
                error={show('password')}
                hint={isRegister ? 'At least 8 characters' : undefined}
              />
              {isRegister && form.password && (
                <div className="mt-2 flex items-center gap-2" aria-live="polite">
                  <div className="flex flex-1 gap-1">
                    {[0, 1, 2, 3].map((i) => (
                      <span key={i} className={`h-1 flex-1 rounded-full transition-colors duration-300 ${i < pwStrength ? STRENGTH_COLOR[pwStrength] : 'bg-ink-200 dark:bg-ink-700'}`} />
                    ))}
                  </div>
                  <span className="text-xs text-ink-500">{STRENGTH[pwStrength]}</span>
                </div>
              )}
            </div>
            {isRegister && (
              <Input label="Confirm password" type="password" autoComplete="new-password" value={form.confirm} onChange={set('confirm')} onBlur={blur('confirm')} error={show('confirm')} />
            )}
            <Button type="submit" size="lg" block loading={loading} loadingText={isRegister ? 'Creating account…' : 'Signing in…'} iconRight={ArrowRight}>
              {isRegister ? 'Create account' : 'Sign in'}
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-ink-500 dark:text-ink-400">
            {isRegister ? 'Already bank with us? ' : 'New to Dominex? '}
            <Link to={isRegister ? '/signin' : '/register'} className="font-medium text-ink-900 underline-offset-4 hover:underline dark:text-white">
              {isRegister ? 'Sign in' : 'Create an account'}
            </Link>
          </p>

          <div className="mt-10 flex items-center justify-center gap-2 text-xs text-ink-400">
            <Lock className="h-3.5 w-3.5" aria-hidden /> Your session is encrypted and protected
          </div>
        </div>
        <footer className="flex justify-center gap-4 text-xs text-ink-400">
          <Link to="/status" className="inline-flex items-center gap-1.5 hover:text-ink-700 dark:hover:text-ink-200">
            <Activity className="h-3.5 w-3.5" aria-hidden /> System status
          </Link>
        </footer>
      </main>
    </div>
  );
}
