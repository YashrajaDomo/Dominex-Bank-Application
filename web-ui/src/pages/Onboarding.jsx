import { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { ArrowRight, Check, LogOut, PartyPopper } from 'lucide-react';
import Logo from '../components/Logo';
import { Card } from '../components/ui/Card';
import Button from '../components/ui/Button';
import AccountNumber from '../components/ui/AccountNumber';
import ProfileForm from '../components/forms/ProfileForm';
import KycForm from '../components/forms/KycForm';
import OpenAccountForm from '../components/forms/OpenAccountForm';
import { ThemeToggle } from '../components/layout/TopBar';
import { FullPageLoader } from '../components/layout/Guards';
import { useAuth } from '../context/AuthContext';
import { useProfile } from '../context/ProfileContext';
import { useToast } from '../context/ToastContext';
import { Accounts, Customers } from '../lib/api';
import { ACCOUNT_TYPE_LABEL } from '../lib/format';

const STEPS = ['Your details', 'Verify identity', 'Open account'];

function Stepper({ step }) {
  return (
    <ol className="mb-8 flex items-center gap-2" aria-label="Onboarding progress">
      {STEPS.map((label, i) => {
        const done = i < step;
        const active = i === step;
        return (
          <li key={label} className="flex flex-1 items-center gap-2" aria-current={active ? 'step' : undefined}>
            <span
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold transition-colors ${
                done ? 'bg-brand-500 text-white' : active ? 'bg-ink-900 text-white dark:bg-white dark:text-ink-900' : 'bg-ink-100 text-ink-400 dark:bg-ink-800'
              }`}
            >
              {done ? <Check className="h-4 w-4" /> : i + 1}
            </span>
            <span className={`hidden text-sm font-medium sm:block ${active ? 'text-ink-900 dark:text-white' : 'text-ink-400'}`}>
              {label}
              {i === 1 && <span className="ml-1 text-xs font-normal">(optional)</span>}
            </span>
            {i < STEPS.length - 1 && <span className={`h-px flex-1 ${done ? 'bg-brand-400' : 'bg-ink-200 dark:bg-ink-700'}`} />}
          </li>
        );
      })}
    </ol>
  );
}

export default function Onboarding() {
  const { user, logout, isAdmin } = useAuth();
  const { status, setProfile, reload } = useProfile();
  const toast = useToast();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [started, setStarted] = useState(false);
  const [account, setAccount] = useState(null);

  useEffect(() => {
    if (status === 'missing') setStarted(true);
  }, [status]);

  if (isAdmin) return <Navigate to="/admin/knowledge" replace />;
  if (status === 'loading') return <FullPageLoader />;
  if (!started && status === 'ready') return <Navigate to="/" replace />;

  const createProfile = async (body) => {
    try {
      const p = await Customers.create(body);
      setProfile(p);
      toast.success('Profile saved', 'Nice to meet you, ' + (p?.fullName || body.fullName).split(' ')[0] + '.');
      setStep(1);
    } catch (e) {
      if (e.status === 409) {
        await reload();
        setStep(1);
        return;
      }
      toast.error(e, "We couldn't save your profile");
    }
  };

  const submitKyc = async (body) => {
    try {
      const p = await Customers.kyc(body);
      setProfile(p);
      toast.success('Identity verified', 'Your e-KYC is complete.');
      setStep(2);
    } catch (e) {
      toast.error(e, 'Verification failed');
    }
  };

  const openAccount = async (body) => {
    try {
      const a = await Accounts.open(body);
      setAccount(a);
      setStep(3);
    } catch (e) {
      toast.error(e, "We couldn't open your account");
    }
  };

  const finish = async () => {
    await reload();
    navigate('/', { replace: true });
  };

  const firstName = (user?.fullName || '').split(' ')[0];

  return (
    <div className="min-h-screen bg-gradient-to-b from-white to-ink-50 dark:from-ink-950 dark:to-ink-950">
      <header className="mx-auto flex max-w-3xl items-center justify-between px-5 py-5">
        <Logo size="h-8 w-8" />
        <div className="flex items-center gap-1">
          <ThemeToggle />
          <Button variant="ghost" size="sm" icon={LogOut} onClick={logout}>
            Sign out
          </Button>
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-5 pb-16 pt-4">
        {step < 3 ? (
          <>
            <p className="text-sm font-medium text-brand-600 dark:text-brand-400">Welcome{firstName ? `, ${firstName}` : ''}</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink-900 sm:text-3xl dark:text-white">Let's set up your account</h1>
            <p className="mb-8 mt-2 text-sm text-ink-500 dark:text-ink-400">Three quick steps and you're ready to bank.</p>
            <Stepper step={step} />
          </>
        ) : null}

        <Card className="animate-slide-up" key={step}>
          {step === 0 && (
            <>
              <h2 className="text-lg font-semibold text-ink-900 dark:text-white">Tell us about yourself</h2>
              <p className="mb-6 mt-1 text-sm text-ink-500 dark:text-ink-400">We use this to set up your customer profile.</p>
              <ProfileForm initial={{ fullName: user?.fullName }} onSubmit={createProfile} submitText="Save and continue" submitIcon={ArrowRight} />
            </>
          )}
          {step === 1 && (
            <>
              <h2 className="text-lg font-semibold text-ink-900 dark:text-white">Verify your identity</h2>
              <p className="mb-6 mt-1 text-sm text-ink-500 dark:text-ink-400">
                Instant e-KYC unlocks higher limits. You can skip this and do it later from your profile.
              </p>
              <KycForm
                onSubmit={submitKyc}
                submitText="Verify and continue"
                secondary={
                  <Button variant="ghost" onClick={() => setStep(2)}>
                    Skip for now
                  </Button>
                }
              />
            </>
          )}
          {step === 2 && (
            <>
              <h2 className="text-lg font-semibold text-ink-900 dark:text-white">Open your first account</h2>
              <p className="mb-6 mt-1 text-sm text-ink-500 dark:text-ink-400">Choose an account type — you can open more at any time.</p>
              <OpenAccountForm onSubmit={openAccount} submitText="Open account" />
            </>
          )}
          {step === 3 && (
            <div className="py-6 text-center">
              <span className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 ring-1 ring-brand-100 dark:bg-brand-500/10 dark:ring-brand-500/20">
                <PartyPopper className="h-8 w-8" aria-hidden />
              </span>
              <h2 className="text-2xl font-semibold tracking-tight text-ink-900 dark:text-white">You're all set</h2>
              <p className="mx-auto mt-2 max-w-sm text-sm text-ink-500 dark:text-ink-400">
                Your {ACCOUNT_TYPE_LABEL[account?.type] || ''} account is open and ready to use.
              </p>
              {account && (
                <div className="mx-auto mt-6 inline-flex flex-col items-center gap-1 rounded-2xl bg-ink-50 px-6 py-4 dark:bg-ink-800">
                  <span className="text-xs text-ink-500">{account.nickname || 'Account number'}</span>
                  <AccountNumber value={account.accountNumber} className="text-base text-ink-900 dark:text-white" />
                </div>
              )}
              <div className="mt-8">
                <Button size="lg" iconRight={ArrowRight} onClick={finish}>
                  Go to my dashboard
                </Button>
              </div>
            </div>
          )}
        </Card>
      </main>
    </div>
  );
}
