import Dialog from '../ui/Dialog';
import OpenAccountForm from '../forms/OpenAccountForm';
import Button from '../ui/Button';
import { Accounts } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { maskAccount } from '../../lib/format';

export default function OpenAccountDialog({ open, onClose, onOpened }) {
  const toast = useToast();
  const submit = async (body) => {
    try {
      const a = await Accounts.open(body);
      toast.success('Account opened', `${a.nickname || 'Your new account'} · ${maskAccount(a.accountNumber)} is ready.`);
      onOpened?.(a);
      onClose();
    } catch (e) {
      toast.error(e, "We couldn't open the account");
    }
  };
  return (
    <Dialog open={open} onClose={onClose} title="Open a new account" description="Choose a type and an optional nickname." size="md">
      <OpenAccountForm
        onSubmit={submit}
        secondary={
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
        }
      />
    </Dialog>
  );
}
