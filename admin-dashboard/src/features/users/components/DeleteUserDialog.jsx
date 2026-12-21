import { useState } from 'react';
import {
  Alert,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Typography,
} from '@mui/material';
import usersApi from '@/features/users/api/users.api';
import { parseApiError } from '@/shared/rbac/rbacHelpers';

export default function DeleteUserDialog({ open, onClose, onDeleted, user = null }) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');

  const handleConfirm = async () => {
    if (!user?.id) return;
    setDeleting(true);
    setError('');
    try {
      await usersApi.remove(user.id);
      onDeleted?.();
      onClose();
    } catch (err) {
      setError(parseApiError(err, 'Failed to delete user.').message);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Dialog open={open} onClose={deleting ? undefined : onClose} maxWidth="xs" fullWidth>
      <DialogTitle sx={{ fontWeight: 700, color: '#2A3547' }}>Delete User</DialogTitle>
      <DialogContent dividers sx={{ borderColor: '#E5EAEF' }}>
        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}
        <Typography variant="body1" color="text.primary" sx={{ mb: 1 }}>
          Are you sure you want to delete{' '}
          <strong>{user?.full_name || user?.email}</strong>?
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Account email: {user?.email}. This action removes their access immediately.
        </Typography>
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button onClick={onClose} disabled={deleting} color="inherit">
          Cancel
        </Button>
        <Button
          onClick={handleConfirm}
          variant="contained"
          color="error"
          disabled={deleting}
          startIcon={deleting ? <CircularProgress size={16} color="inherit" /> : null}
          sx={{ borderRadius: '7px' }}
        >
          Delete User
        </Button>
      </DialogActions>
    </Dialog>
  );
}
