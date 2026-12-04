import Button from './Button';
import Dialog from './Dialog';

export default function ConfirmDialog({ open, onClose, onConfirm, title, description, confirmText = 'Confirm', tone = 'danger', loading, children }) {
  return (
    <Dialog
      open={open}
      onClose={loading ? undefined : onClose}
      dismissable={!loading}
      title={title}
      description={description}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button variant={tone === 'danger' ? 'danger' : 'primary'} onClick={onConfirm} loading={loading} data-autofocus>
            {confirmText}
          </Button>
        </>
      }
    >
      {children}
    </Dialog>
  );
}
