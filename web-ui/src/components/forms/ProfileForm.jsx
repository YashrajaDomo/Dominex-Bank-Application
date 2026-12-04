import { useState } from 'react';
import { Input } from '../ui/Field';
import Button from '../ui/Button';
import { dobError, isPhone } from '../../lib/validation';

/**
 * Customer profile form. In `create` mode it includes date of birth
 * (POST /customers); in edit mode only PUT-able fields are shown.
 */
export default function ProfileForm({ initial = {}, mode = 'create', onSubmit, submitText = 'Continue', onCancel, submitIcon }) {
  const [f, setF] = useState({
    fullName: initial.fullName || '',
    phone: initial.phone || '',
    dateOfBirth: initial.dateOfBirth ? String(initial.dateOfBirth).slice(0, 10) : '',
    address: initial.address || '',
    city: initial.city || '',
  });
  const [touched, setTouched] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);

  const errors = {};
  if (f.fullName.trim().length < 2) errors.fullName = 'Enter your full name';
  if (!isPhone(f.phone)) errors.phone = 'Enter a valid mobile number, e.g. +91 98765 43210';
  if (mode === 'create') {
    const d = dobError(f.dateOfBirth);
    if (d) errors.dateOfBirth = d;
  }
  if (f.address.trim().length < 5) errors.address = 'Enter your residential address';
  if (f.city.trim().length < 2) errors.city = 'Enter your city';

  const show = (k) => ((touched[k] || submitted) && errors[k]) || undefined;
  const bind = (k) => ({
    value: f[k],
    onChange: (e) => setF((s) => ({ ...s, [k]: e.target.value })),
    onBlur: () => setTouched((t) => ({ ...t, [k]: true })),
    error: show(k),
  });

  const submit = async (e) => {
    e.preventDefault();
    setSubmitted(true);
    if (Object.keys(errors).length) return;
    setLoading(true);
    try {
      const body = { fullName: f.fullName.trim(), phone: f.phone.trim(), address: f.address.trim(), city: f.city.trim() };
      if (mode === 'create') body.dateOfBirth = f.dateOfBirth;
      await onSubmit(body);
    } finally {
      setLoading(false);
    }
  };

  const maxDob = new Date();
  maxDob.setFullYear(maxDob.getFullYear() - 18);

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Full name (as on ID)" autoComplete="name" className="sm:col-span-2" {...bind('fullName')} />
        <Input label="Mobile number" type="tel" autoComplete="tel" placeholder="+91 98765 43210" {...bind('phone')} />
        {mode === 'create' && (
          <Input label="Date of birth" type="date" max={maxDob.toISOString().slice(0, 10)} {...bind('dateOfBirth')} />
        )}
        <Input label="Address" autoComplete="street-address" placeholder="Flat, street, locality" className={mode === 'create' ? 'sm:col-span-2' : ''} {...bind('address')} />
        <Input label="City" autoComplete="address-level2" placeholder="Bengaluru" {...bind('city')} />
      </div>
      <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
        {onCancel && (
          <Button variant="secondary" onClick={onCancel} disabled={loading}>
            Cancel
          </Button>
        )}
        <Button type="submit" loading={loading} iconRight={submitIcon}>
          {submitText}
        </Button>
      </div>
    </form>
  );
}
