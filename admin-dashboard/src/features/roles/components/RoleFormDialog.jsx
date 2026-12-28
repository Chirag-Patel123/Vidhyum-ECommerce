import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Drawer,
  FormControlLabel,
  Grid,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import rolesApi from '@/features/roles/api/roles.api';
import { parseApiError } from '@/shared/rbac/rbacHelpers';

export function extractRolePermissionCodes(role) {
  if (!role) return [];
  if (Array.isArray(role.permission_codes)) return role.permission_codes;
  if (Array.isArray(role.permissions)) {
    return role.permissions.map((p) => (typeof p === 'string' ? p : p.code)).filter(Boolean);
  }
  return [];
}

function slugifyRoleName(name) {
  return String(name)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

export default function RoleFormDialog({
  open,
  onClose,
  onSaved,
  role = null,
  allPermissions = [],
  readOnly = false,
}) {
  const isEdit = Boolean(role?.id);
  const isSystem = Boolean(role?.is_system);

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [description, setDescription] = useState('');
  const [selectedCodes, setSelectedCodes] = useState([]);
  const [fieldErrors, setFieldErrors] = useState({});
  const [permSearch, setPermSearch] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFieldErrors({});
    setSubmitError('');

    if (role) {
      setName(role.name || '');
      setSlug(role.slug || '');
      setSlugTouched(true);
      setDescription(role.description || '');
      setSelectedCodes(extractRolePermissionCodes(role));
    } else {
      setName('');
      setSlug('');
      setSlugTouched(false);
      setDescription('');
      setSelectedCodes(['dashboard.view']);
    }
  }, [open, role]);

  const groupedPermissions = useMemo(() => {
    const groups = {};
    for (const perm of allPermissions) {
      const moduleKey = (perm.module || perm.code?.split('.')[0] || 'general').toUpperCase();
      if (!groups[moduleKey]) groups[moduleKey] = [];
      groups[moduleKey].push(perm);
    }
    return Object.entries(groups);
  }, [allPermissions]);

  const handleNameChange = (e) => {
    const nextName = e.target.value;
    setName(nextName);
    if (!isEdit && !slugTouched) {
      setSlug(slugifyRoleName(nextName));
    }
    if (fieldErrors.name) setFieldErrors((prev) => ({ ...prev, name: '' }));
  };

  const toggleCode = (code) => {
    if (readOnly) return;
    setSelectedCodes((prev) =>
      prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code]
    );
  };

  const toggleModule = (perms) => {
    if (readOnly) return;
    const moduleCodes = perms.map((p) => p.code);
    const allChecked = moduleCodes.every((c) => selectedCodes.includes(c));
    setSelectedCodes((prev) => {
      if (allChecked) {
        return prev.filter((c) => !moduleCodes.includes(c));
      }
      return Array.from(new Set([...prev, ...moduleCodes]));
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (readOnly) return;

    const errors = {};
    if (!name.trim()) errors.name = 'Role name is required.';
    if (!slug.trim()) errors.slug = 'Role slug is required.';
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    setSubmitError('');
    try {
      const payload = {
        name: name.trim(),
        ...(isSystem ? {} : { slug: slug.trim() }),
        description: description.trim(),
        permission_codes: selectedCodes,
      };

      if (isEdit) {
        await rolesApi.update(role.id, payload);
      } else {
        await rolesApi.create(payload);
      }
      onSaved?.();
      onClose();
    } catch (err) {
      const parsed = parseApiError(err, `Failed to ${isEdit ? 'update' : 'create'} role.`);
      setSubmitError(parsed.message);
      setFieldErrors((prev) => ({ ...prev, ...parsed.fieldErrors }));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={submitting ? undefined : onClose}
      PaperProps={{
        component: 'form',
        onSubmit: handleSubmit,
        noValidate: true,
        sx: { width: { xs: '100%', sm: 680, md: 760 }, display: 'flex', flexDirection: 'column' },
      }}
    >
      <Box sx={{ px: 3, py: 2, borderBottom: 1, borderColor: 'divider', fontWeight: 700, fontSize: '1.1rem', color: 'text.primary', flexShrink: 0 }}>
        {readOnly ? `Role Details: ${role?.name}` : isEdit ? `Edit Role: ${role?.name}` : 'Create Custom Role'}
      </Box>

      <Box sx={{ p: 3, flexGrow: 1, overflowY: 'auto' }}>
          {submitError && (
            <Alert severity="error" sx={{ mb: 2.5 }}>
              {submitError}
            </Alert>
          )}

          {isSystem && !readOnly && (
            <Alert severity="info" sx={{ mb: 2.5 }}>
              This is a built-in system role. Its slug is locked, and removing critical Admin permissions may be restricted.
            </Alert>
          )}

          <Grid container spacing={2.2} sx={{ mb: 3 }}>
            <Grid item xs={12} sm={6}>
              <TextField
                label="Role Name"
                value={name}
                onChange={handleNameChange}
                error={Boolean(fieldErrors.name)}
                helperText={fieldErrors.name}
                disabled={readOnly || isSystem}
                fullWidth
                required
              />
            </Grid>

            <Grid item xs={12} sm={6}>
              <TextField
                label="Role Slug"
                value={slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(e.target.value);
                  if (fieldErrors.slug) setFieldErrors((prev) => ({ ...prev, slug: '' }));
                }}
                error={Boolean(fieldErrors.slug)}
                helperText={fieldErrors.slug || 'Unique lowercase identifier (e.g. auditor)'}
                disabled={readOnly || isSystem}
                fullWidth
                required
              />
            </Grid>

            <Grid item xs={12}>
              <TextField
                label="Description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                disabled={readOnly}
                fullWidth
                multiline
                minRows={2}
              />
            </Grid>
          </Grid>

          <Divider sx={{ mb: 2.5, borderColor: '#E5EAEF' }} />

          <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1} sx={{ mb: 1.5 }}>
            <Typography variant="subtitle1" fontWeight={700} color="#2A3547">
              Permission Matrix ({selectedCodes.length} selected)
            </Typography>
            {!readOnly && (
              <Stack direction="row" spacing={1}>
                <Button
                  size="small"
                  variant="outlined"
                  onClick={() => setSelectedCodes(allPermissions.map((p) => p.code))}
                >
                  Select All
                </Button>
                <Button
                  size="small"
                  variant="outlined"
                  color="inherit"
                  onClick={() => setSelectedCodes([])}
                >
                  Clear All
                </Button>
              </Stack>
            )}
          </Stack>

          <TextField
            size="small"
            fullWidth
            placeholder="Search permissions or modules..."
            value={permSearch}
            onChange={(e) => setPermSearch(e.target.value)}
            sx={{ mb: 2 }}
          />

          <Grid container spacing={2}>
            {groupedPermissions
              .map(([moduleName, perms]) => {
                const q = permSearch.trim().toLowerCase();
                if (!q) return [moduleName, perms];
                if (moduleName.toLowerCase().includes(q)) return [moduleName, perms];
                return [
                  moduleName,
                  perms.filter(
                    (p) =>
                      (p.name || '').toLowerCase().includes(q) ||
                      (p.code || '').toLowerCase().includes(q) ||
                      (p.description || '').toLowerCase().includes(q)
                  ),
                ];
              })
              .filter(([, perms]) => perms.length > 0)
              .map(([moduleName, perms]) => {
              const allChecked = perms.every((p) => selectedCodes.includes(p.code));
              const someChecked = perms.some((p) => selectedCodes.includes(p.code)) && !allChecked;

              return (
                <Grid item xs={12} sm={6} key={moduleName}>
                  <Paper
                    variant="outlined"
                    sx={{ p: 2, borderRadius: '7px', borderColor: '#E5EAEF', height: '100%' }}
                  >
                    <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                      <FormControlLabel
                        control={
                          <Checkbox
                            size="small"
                            checked={allChecked}
                            indeterminate={someChecked}
                            disabled={readOnly}
                            onChange={() => toggleModule(perms)}
                          />
                        }
                        label={
                          <Typography variant="subtitle2" fontWeight={700} color="#2A3547">
                            {moduleName}
                          </Typography>
                        }
                      />
                    </Stack>

                    <Stack spacing={0.5} sx={{ pl: 1 }}>
                      {perms.map((perm) => (
                        <FormControlLabel
                          key={perm.code}
                          control={
                            <Checkbox
                              size="small"
                              checked={selectedCodes.includes(perm.code)}
                              disabled={readOnly}
                              onChange={() => toggleCode(perm.code)}
                            />
                          }
                          label={
                            <Box>
                              <Typography variant="body2" fontWeight={600} color="#2A3547">
                                {perm.name || perm.code}
                              </Typography>
                              {perm.description && (
                                <Typography variant="caption" color="#5A6A85" display="block">
                                  {perm.description}
                                </Typography>
                              )}
                            </Box>
                          }
                        />
                      ))}
                    </Stack>
                  </Paper>
                </Grid>
              );
            })}
          </Grid>
      </Box>

      <Box sx={{ px: 3, py: 2, borderTop: 1, borderColor: 'divider', bgcolor: 'background.default', display: 'flex', justifyContent: 'flex-end', gap: 1.5, flexShrink: 0 }}>
        <Button variant="outlined" onClick={onClose} disabled={submitting}>
          {readOnly ? 'Close' : 'Cancel'}
        </Button>
        {!readOnly && (
          <Button
            type="submit"
            variant="contained"
            disabled={submitting}
            startIcon={submitting ? <CircularProgress size={16} color="inherit" /> : null}
            sx={{ px: 3, borderRadius: '7px' }}
          >
            {isEdit ? 'Save Role' : 'Create Role'}
          </Button>
        )}
      </Box>
    </Drawer>
  );
}
