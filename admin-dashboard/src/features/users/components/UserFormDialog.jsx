import { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  FormHelperText,
  Grid,
  InputLabel,
  MenuItem,
  Select,
  Switch,
  TextField,
} from '@mui/material';
import usersApi from '@/features/users/api/users.api';
import { parseApiError } from '@/shared/rbac/rbacHelpers';

const INITIAL_FORM = {
  full_name: '',
  username: '',
  email: '',
  password: '',
  role_id: '',
  department: '',
  phone: '',
  is_active: true,
};

export default function UserFormDialog({
  open,
  onClose,
  onSaved,
  user = null,
  roles = [],
  currentUserId,
  isSuperadmin = false,
}) {
  const isEdit = Boolean(user);
  const isSelf = isEdit && user?.id === currentUserId;
  const assignableRoles = isSuperadmin
    ? roles
    : roles.filter((r) => r.slug !== 'superadmin' || r.id === user?.role?.id);

  const [form, setForm] = useState(INITIAL_FORM);
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFieldErrors({});
    setSubmitError('');

    if (user) {
      setForm({
        full_name: user.full_name || '',
        username: user.username || '',
        email: user.email || '',
        password: '',
        role_id: user.role?.id ?? user.role_id ?? '',
        department: user.department || '',
        phone: user.phone || '',
        is_active: user.is_active ?? true,
      });
    } else {
      const defaultRole = assignableRoles.find((r) => r.slug === 'buyer') || assignableRoles[0];
      setForm({
        ...INITIAL_FORM,
        role_id: defaultRole?.id ?? '',
      });
    }
  }, [open, user, roles]);

  const handleChange = (field) => (event) => {
    const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value;
    setForm((prev) => ({ ...prev, [field]: value }));
    if (fieldErrors[field]) {
      setFieldErrors((prev) => ({ ...prev, [field]: '' }));
    }
  };

  const validate = () => {
    const errors = {};
    if (!form.full_name.trim()) errors.full_name = 'Full name is required.';
    if (!form.username.trim()) errors.username = 'Username is required.';
    if (!form.email.trim()) errors.email = 'Email address is required.';
    if (!isEdit && (!form.password || form.password.length < 8)) {
      errors.password = 'Password must be at least 8 characters.';
    }
    if (!form.role_id) errors.role_id = 'Please select a role.';
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!validate()) return;

    setSubmitting(true);
    setSubmitError('');

    try {
      if (isEdit) {
        const updatePayload = {
          full_name: form.full_name.trim(),
          email: form.email.trim(),
          department: form.department.trim(),
          phone: form.phone.trim(),
        };
        await usersApi.update(user.id, updatePayload);

        const originalRoleId = user.role?.id ?? user.role_id;
        if (Number(form.role_id) !== Number(originalRoleId)) {
          await usersApi.assignRole(user.id, Number(form.role_id));
        }

        if (!isSelf && Boolean(form.is_active) !== Boolean(user.is_active)) {
          await usersApi.updateStatus(user.id, Boolean(form.is_active));
        }
      } else {
        await usersApi.create({
          full_name: form.full_name.trim(),
          email: form.email.trim(),
          password: form.password,
          role_id: Number(form.role_id),
          department: form.department.trim(),
          phone: form.phone.trim(),
          is_active: Boolean(form.is_active),
        });
      }

      onSaved?.();
      onClose();
    } catch (err) {
      const parsed = parseApiError(err, `Failed to ${isEdit ? 'update' : 'create'} user.`);
      setSubmitError(parsed.message);
      setFieldErrors((prev) => ({ ...prev, ...parsed.fieldErrors }));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onClose={submitting ? undefined : onClose} maxWidth="sm" fullWidth>
      <Box component="form" onSubmit={handleSubmit} noValidate>
        <DialogTitle sx={{ fontWeight: 700, color: '#2A3547', pb: 1 }}>
          {isEdit ? 'Edit User Account' : 'Add New User'}
        </DialogTitle>

        <DialogContent dividers sx={{ borderColor: '#E5EAEF' }}>
          {submitError && (
            <Alert severity="error" sx={{ mb: 2.5 }}>
              {submitError}
            </Alert>
          )}

          <Grid container spacing={2.2} sx={{ mt: 0.2 }}>
            <Grid item xs={12}>
              <TextField
                label="Full Name"
                value={form.full_name}
                onChange={handleChange('full_name')}
                error={Boolean(fieldErrors.full_name)}
                helperText={fieldErrors.full_name}
                fullWidth
                required
              />
            </Grid>

            <Grid item xs={12}>
              <TextField
                label="Username"
                value={form.username}
                onChange={handleChange('username')}
                error={Boolean(fieldErrors.username)}
                helperText={fieldErrors.username}
                fullWidth
                required
              />
            </Grid>

            <Grid item xs={12}>
              <TextField
                label="Email Address"
                type="email"
                value={form.email}
                onChange={handleChange('email')}
                error={Boolean(fieldErrors.email)}
                helperText={fieldErrors.email}
                fullWidth
                required
              />
            </Grid>

            {!isEdit && (
              <Grid item xs={12}>
                <TextField
                  label="Initial Password"
                  type="password"
                  value={form.password}
                  onChange={handleChange('password')}
                  error={Boolean(fieldErrors.password)}
                  helperText={fieldErrors.password || 'Minimum 8 characters'}
                  fullWidth
                  required
                />
              </Grid>
            )}

            <Grid item xs={12} sm={6}>
              <FormControl
                fullWidth
                error={Boolean(fieldErrors.role_id || fieldErrors.role)}
                disabled={isSelf && !isSuperadmin}
                required
              >
                <InputLabel id="user-role-select-label">Assigned Role</InputLabel>
                <Select
                  labelId="user-role-select-label"
                  label="Assigned Role"
                  value={form.role_id}
                  onChange={handleChange('role_id')}
                >
                  {assignableRoles.map((role) => (
                    <MenuItem key={role.id} value={role.id}>
                      {role.name}
                    </MenuItem>
                  ))}
                </Select>
                {(fieldErrors.role_id || fieldErrors.role) ? (
                  <FormHelperText>{fieldErrors.role_id || fieldErrors.role}</FormHelperText>
                ) : isSelf && !isSuperadmin ? (
                  <FormHelperText>Only Superadmin can change an Admin&apos;s role.</FormHelperText>
                ) : null}
              </FormControl>
            </Grid>

            <Grid item xs={12} sm={6}>
              <TextField
                label="Department"
                value={form.department}
                onChange={handleChange('department')}
                error={Boolean(fieldErrors.department)}
                helperText={fieldErrors.department}
                fullWidth
              />
            </Grid>

            <Grid item xs={12} sm={6}>
              <TextField
                label="Phone"
                value={form.phone}
                onChange={handleChange('phone')}
                error={Boolean(fieldErrors.phone)}
                helperText={fieldErrors.phone}
                fullWidth
              />
            </Grid>

            <Grid item xs={12} sm={6} sx={{ display: 'flex', alignItems: 'center' }}>
              <FormControlLabel
                control={
                  <Switch
                    checked={Boolean(form.is_active)}
                    onChange={handleChange('is_active')}
                    disabled={isSelf}
                    color="primary"
                  />
                }
                label={isSelf ? 'Active (Current User)' : 'Active Account'}
              />
            </Grid>
          </Grid>
        </DialogContent>

        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button onClick={onClose} disabled={submitting} color="inherit">
            Cancel
          </Button>
          <Button
            type="submit"
            variant="contained"
            disabled={submitting}
            startIcon={submitting ? <CircularProgress size={16} color="inherit" /> : null}
            sx={{ px: 3, borderRadius: '7px' }}
          >
            {isEdit ? 'Save Changes' : 'Create User'}
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}
