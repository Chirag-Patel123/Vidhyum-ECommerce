import { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Drawer,
  Stack,
  Typography,
} from '@mui/material';
import rolesApi from '@/features/roles/api/roles.api';
import { parseApiError } from '@/shared/rbac/rbacHelpers';

export default function DeleteRoleDialog({ open, onClose, onDeleted, role = null }) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');

  const handleConfirm = async () => {
    if (!role?.id) return;
    setDeleting(true);
    setError('');
    try {
      await rolesApi.remove(role.id);
      onDeleted?.();
      onClose();
    } catch (err) {
      setError(parseApiError(err, 'Failed to delete role.').message);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={deleting ? undefined : onClose}
      PaperProps={{ sx: { width: { xs: '100%', sm: 400 }, display: 'flex', flexDirection: 'column' } }}
    >
      <Box sx={{ px: 3, py: 2, borderBottom: 1, borderColor: 'divider', fontWeight: 700, fontSize: '1.1rem', color: 'text.primary' }}>
        Delete Role
      </Box>
      <Box sx={{ p: 3, flexGrow: 1, overflowY: 'auto' }}>
        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}
        <Typography variant="body1" color="text.primary" sx={{ mb: 1 }}>
          Are you sure you want to delete the <strong>{role?.name}</strong> role?
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Custom roles can only be deleted when no users are assigned to them.
        </Typography>
      </Box>
      <Stack direction="row" spacing={1.5} justifyContent="flex-end" sx={{ px: 3, py: 2, borderTop: 1, borderColor: 'divider', bgcolor: 'background.default' }}>
        <Button variant="outlined" onClick={onClose} disabled={deleting}>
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
          Delete Role
        </Button>
      </Stack>
    </Drawer>
  );
}
