import { useState } from 'react';
import { BadgeCheck, Mail, MapPin, Pencil, Phone, ShieldAlert, ShieldCheck, UserRound, CalendarDays } from 'lucide-react';
import PageHeader from '../components/ui/PageHeader';
import { Card, CardHeader } from '../components/ui/Card';
import Button from '../components/ui/Button';
import Badge, { KYC_TONE } from '../components/ui/Badge';
import ProfileForm from '../components/forms/ProfileForm';
import KycForm from '../components/forms/KycForm';
import ErrorState from '../components/ui/ErrorState';
import { useProfile } from '../context/ProfileContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Customers } from '../lib/api';
import { formatDate, initials } from '../lib/format';
import { KYC_DOCS } from '../lib/validation';

function Row({ icon: Icon, label, value }) {
  return (
    <div className="flex items-start gap-3 py-3">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-ink-400" aria-hidden />
      <div className="min-w-0">
        <dt className="text-xs text-ink-500 dark:text-ink-400">{label}</dt>
        <dd className="text-sm font-medium text-ink-900 dark:text-white">{value || '—'}</dd>
      </div>
    </div>
  );
}

export default function Profile() {
  const { profile, setProfile, status, error, reload } = useProfile();
  const { user } = useAuth();
  const toast = useToast();
  const [editing, setEditing] = useState(false);

  if (status === 'error') return <Card><ErrorState error={error} onRetry={reload} /></Card>;
  if (!profile) return null;

  const save = async (body) => {
    try {
      const p = await Customers.update(body);
      setProfile(p);
      setEditing(false);
      toast.success('Profile updated');
    } catch (e) {
      toast.error(e, "Couldn't update your profile");
    }
  };

  const verify = async (body) => {
    try {
      const p = await Customers.kyc(body);
      setProfile(p);
      toast.success('Identity verified', 'Your KYC status is now ' + (p?.kycStatus || 'updated').toLowerCase() + '.');
    } catch (e) {
      toast.error(e, 'Verification failed');
    }
  };

  const kyc = profile.kycStatus || 'PENDING';

  return (
    <>
      <PageHeader title="Profile" description="Your personal details and identity verification." />
      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <Card>
          <div className="mb-6 flex items-center gap-4">
            <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-400 to-brand-700 text-xl font-semibold text-white shadow-soft">
              {initials(profile.fullName)}
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-lg font-semibold text-ink-900 dark:text-white">{profile.fullName}</h2>
              <p className="text-sm text-ink-500 dark:text-ink-400">Customer since {formatDate(profile.createdAt)}</p>
            </div>
            {!editing && (
              <Button variant="secondary" size="sm" icon={Pencil} onClick={() => setEditing(true)}>
                Edit
              </Button>
            )}
          </div>
          {editing ? (
            <ProfileForm mode="edit" initial={profile} onSubmit={save} submitText="Save changes" onCancel={() => setEditing(false)} />
          ) : (
            <dl className="grid divide-ink-100 sm:grid-cols-2 sm:gap-x-6 dark:divide-ink-800">
              <Row icon={Mail} label="Email" value={profile.email || user?.email} />
              <Row icon={Phone} label="Mobile" value={profile.phone} />
              <Row icon={CalendarDays} label="Date of birth" value={formatDate(profile.dateOfBirth)} />
              <Row icon={UserRound} label="Role" value={user?.role === 'ADMIN' ? 'Administrator' : 'Personal banking'} />
              <Row icon={MapPin} label="Address" value={profile.address} />
              <Row icon={MapPin} label="City" value={profile.city} />
            </dl>
          )}
        </Card>

        <Card>
          <CardHeader
            title="Identity verification"
            icon={kyc === 'VERIFIED' ? ShieldCheck : ShieldAlert}
            action={<Badge tone={KYC_TONE[kyc]} dot>{kyc}</Badge>}
          />
          {kyc === 'VERIFIED' ? (
            <div className="rounded-xl bg-brand-50 p-4 dark:bg-brand-500/10">
              <p className="flex items-center gap-2 text-sm font-semibold text-brand-800 dark:text-brand-200">
                <BadgeCheck className="h-4 w-4" /> You're fully verified
              </p>
              <p className="mt-1 text-sm text-brand-700 dark:text-brand-300">
                {KYC_DOCS[profile.kycDocumentType]?.label || profile.kycDocumentType || 'Document'} ending{' '}
                <span className="font-mono">{profile.kycDocumentLast4 || '••••'}</span>
              </p>
            </div>
          ) : (
            <>
              <p className="mb-5 text-sm text-ink-500 dark:text-ink-400">
                {kyc === 'REJECTED'
                  ? 'Your last verification was unsuccessful. Please try again with a valid document.'
                  : 'Complete instant e-KYC to unlock the full Dominex experience.'}
              </p>
              <KycForm onSubmit={verify} />
            </>
          )}
        </Card>
      </div>
    </>
  );
}
