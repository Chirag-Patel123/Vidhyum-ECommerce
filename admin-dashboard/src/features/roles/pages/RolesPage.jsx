import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Grid,
  IconButton,
  Paper,
  Skeleton,
  Snackbar,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  IconCopy,
  IconEdit,
  IconEye,
  IconLock,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconShieldCheck,
  IconTrash,
  IconUsers,
} from '@tabler/icons-react';
import DashboardCard from '@/shared/components/DashboardCard';
import { useAuth } from '@/features/auth/context/AuthContext';
import rolesApi from '@/features/roles/api/roles.api';
import RoleFormDialog, { extractRolePermissionCodes } from '@/features/roles/components/RoleFormDialog';
import DeleteRoleDialog from '@/features/roles/components/DeleteRoleDialog';
import { getRoleChipStyle, parseApiError, unwrapListResponse } from '@/shared/rbac/rbacHelpers';

export default function RolesPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('roles.manage');

  const [roles, setRoles] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [roleTypeFilter, setRoleTypeFilter] = useState('all');
  const [activeRoleId, setActiveRoleId] = useState(null);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedRole, setSelectedRole] = useState(null);
  const [deletingRole, setDeletingRole] = useState(null);
  const [toast, setToast] = useState({ open: false, message: '', severity: 'success' });

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [rolesResp, permsResp] = await Promise.all([
        rolesApi.list(),
        rolesApi.listPermissions(),
      ]);
      setRoles(unwrapListResponse(rolesResp).items);
      setPermissions(unwrapListResponse(permsResp).items);
    } catch (err) {
      setError(parseApiError(err, 'Failed to load roles and permissions.').message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleOpenCreate = () => {
    setSelectedRole(null);
    setDialogOpen(true);
  };

  const handleOpenRole = (role) => {
    setSelectedRole(role);
    setDialogOpen(true);
  };

  const handleDuplicateRole = (role) => {
    setSelectedRole({
      name: `${role.name} Copy`,
      slug: '',
      description: role.description || '',
      permission_codes: extractRolePermissionCodes(role),
      is_system: false,
    });
    setDialogOpen(true);
  };

  const filteredRoles = roles
    .filter((r) => {
      if (roleTypeFilter === 'system' && !r.is_system) return false;
      if (roleTypeFilter === 'custom' && r.is_system) return false;
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return (r.name || '').toLowerCase().includes(q) || (r.slug || '').toLowerCase().includes(q);
    })
    .sort((a, b) => {
      const rank = (r) => (r.slug === 'superadmin' ? 0 : r.slug === 'admin' ? 1 : 2);
      return rank(a) - rank(b);
    });

  return (
    <Box>
      <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={2} mb={3}>
        <Typography variant="h4" fontWeight={700}>
          Roles &amp; Permissions
        </Typography>
        <Stack direction="row" spacing={1.2}>
          <Button
            variant="outlined"
            size="small"
            startIcon={<IconRefresh size={16} />}
            onClick={fetchData}
          >
            Refresh
          </Button>
          {canManage && (
            <Button
              variant="contained"
              size="small"
              startIcon={<IconPlus size={16} />}
              onClick={handleOpenCreate}
              sx={{ borderRadius: '7px', textTransform: 'none', fontWeight: 600 }}
            >
              Create Custom Role
            </Button>
          )}
        </Stack>
      </Stack>

      {!canManage && (
        <Alert severity="info" sx={{ mb: 2.5, borderRadius: '7px' }}>
          You have <strong>read-only access</strong> to roles and permissions. Only Administrators can create or modify roles.
        </Alert>
      )}

      {error && (
        <Alert severity="error" sx={{ mb: 2.5, borderRadius: '7px' }}>
          {error}
        </Alert>
      )}

      <Paper
        elevation={0}
        sx={{
          p: 2,
          mb: 3,
          borderRadius: 2.5,
          bgcolor: 'background.paper',
          border: 1, borderColor: 'divider',
          boxShadow: '0 2px 10px rgba(15, 23, 42, 0.04)',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 1.25,
        }}
      >
        <TextField
          size="small"
          placeholder="Search role name or slug..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          sx={{ minWidth: 220, flexGrow: 1, bgcolor: 'background.default', borderRadius: 1 }}
          InputProps={{ startAdornment: <IconSearch size={16} style={{ marginRight: 6, opacity: 0.6 }} /> }}
        />
        {['all', 'system', 'custom'].map((t) => (
          <Chip
            key={t}
            label={t === 'all' ? 'All Roles' : t === 'system' ? 'System' : 'Custom'}
            color={roleTypeFilter === t ? 'primary' : 'default'}
            variant={roleTypeFilter === t ? 'filled' : 'outlined'}
            size="small"
            onClick={() => setRoleTypeFilter(t)}
            sx={{ height: 34, textTransform: 'capitalize' }}
          />
        ))}
      </Paper>

        {loading ? (
          <Grid container spacing={2.5}>
            {Array.from({ length: 3 }).map((_, idx) => (
              <Grid item xs={12} md={4} key={idx}>
                <Skeleton variant="rounded" height={210} sx={{ borderRadius: '7px' }} />
              </Grid>
            ))}
          </Grid>
        ) : filteredRoles.length === 0 ? (
          <Typography variant="body1" color="text.secondary" align="center" sx={{ py: 5 }}>
            No roles match your filters.
          </Typography>
        ) : (
          <Grid container spacing={3}>
            <Grid item xs={12} md={4}>
              <Paper elevation={0} sx={{ borderRadius: 2.5, overflow: 'hidden', border: 1, borderColor: 'divider', boxShadow: '0 2px 10px rgba(15, 23, 42, 0.04)', bgcolor: 'background.paper' }}>
                {filteredRoles.map((role) => {
                  const activeRole = filteredRoles.find((r) => r.id === activeRoleId) || filteredRoles[0];
                  const isActive = activeRole?.id === role.id;
                  const codes = extractRolePermissionCodes(role);
                  const chipStyle = getRoleChipStyle(role.slug || role.name);
                  const userCount = role.user_count ?? 0;
                  return (
                    <Box
                      key={role.id}
                      onClick={() => setActiveRoleId(role.id)}
                      sx={{
                        px: 2,
                        py: 1.5,
                        cursor: 'pointer',
                        borderBottom: 1, borderColor: 'divider',
                        bgcolor: isActive ? chipStyle.bg : 'transparent',
                        borderLeft: `4px solid ${isActive ? chipStyle.color : `${chipStyle.color}55`}`,
                        transition: 'background-color 140ms ease, border-color 140ms ease',
                        '&:hover': { bgcolor: isActive ? chipStyle.bg : '#F8FAFC' },
                        '&:last-child': { borderBottom: 0 },
                      }}
                    >
                      <Stack direction="row" justifyContent="space-between" alignItems="center" mb={0.25}>
                        <Typography variant="body2" fontWeight={isActive ? 700 : 600} color={chipStyle.color}>
                          {role.name}
                        </Typography>
                        <Chip
                          size="small"
                          label={role.is_system ? 'System' : 'Custom'}
                          variant={role.is_system ? 'outlined' : 'filled'}
                          sx={{
                            height: 20,
                            fontSize: '0.68rem',
                            fontWeight: 600,
                            ...(role.is_system
                              ? { borderColor: '#CBD5E1', color: '#64748B' }
                              : { bgcolor: '#FEF5E5', color: '#C78200' }),
                          }}
                        />
                      </Stack>
                      <Typography variant="caption" color="text.secondary">
                        {userCount} {userCount === 1 ? 'user' : 'users'} · {codes.length} perms
                      </Typography>
                    </Box>
                  );
                })}
              </Paper>
            </Grid>

            <Grid item xs={12} md={8}>
              {(() => {
                const role = filteredRoles.find((r) => r.id === activeRoleId) || filteredRoles[0];
                if (!role) return null;
                const codes = extractRolePermissionCodes(role);
                const chipStyle = getRoleChipStyle(role.slug || role.name);
                const userCount = role.user_count ?? 0;
                const deleteDisabled = role.is_system || userCount > 0;
                const deleteTooltip = role.is_system
                  ? 'System roles cannot be deleted'
                  : userCount > 0
                    ? 'Reassign users before deleting this role'
                    : 'Delete custom role';
                const grouped = permissions.reduce((acc, p) => {
                  const mod = p.module || (p.code || '').split('.')[0] || 'General';
                  if (!acc[mod]) acc[mod] = [];
                  acc[mod].push(p);
                  return acc;
                }, {});
                const codeSet = new Set(codes);

                return (
                  <Stack spacing={2.5}>
                    <Paper elevation={0} sx={{ px: 3, py: 2.5, borderRadius: 2.5, border: 1, borderColor: 'divider', boxShadow: '0 2px 10px rgba(15, 23, 42, 0.04)', bgcolor: 'background.paper' }}>
                      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} gap={1.5}>
                        <Box>
                          <Stack direction="row" spacing={1} alignItems="center" mb={0.5}>
                            <Chip
                              icon={<IconShieldCheck size={14} />}
                              label={role.name}
                              size="small"
                              sx={{ fontWeight: 700, bgcolor: chipStyle.bg, color: chipStyle.color, '& .MuiChip-icon': { color: chipStyle.color } }}
                            />
                            <Chip
                              size="small"
                              label={`${codes.length}/${permissions.length} perms`}
                              sx={{ height: 22, fontSize: '0.72rem', fontWeight: 700, bgcolor: '#EFF6FF', color: '#1D4ED8', border: '1px solid #BFDBFE' }}
                            />
                            <Typography variant="caption" color="text.secondary" fontWeight={600}>
                              {userCount} {userCount === 1 ? 'user' : 'users'}
                            </Typography>
                          </Stack>
                          <Typography variant="body2" color="text.secondary">
                            {role.description || 'No description provided.'}
                          </Typography>
                        </Box>
                        <Stack direction="row" spacing={0.75} flexShrink={0}>
                          {canManage && (
                            <Button size="small" variant="outlined" startIcon={<IconCopy size={15} />} onClick={() => handleDuplicateRole(role)} sx={{ bgcolor: 'background.paper' }}>
                              Duplicate
                            </Button>
                          )}
                          <Button size="small" variant="contained" startIcon={canManage ? <IconEdit size={15} /> : <IconEye size={15} />} onClick={() => handleOpenRole(role)}>
                            {canManage ? 'Edit' : 'View'}
                          </Button>
                          {canManage && (
                            <Tooltip title={deleteTooltip}>
                              <span>
                                <IconButton size="small" disabled={deleteDisabled} onClick={() => setDeletingRole(role)} sx={{ color: deleteDisabled ? 'text.disabled' : '#FA896B', bgcolor: 'background.paper', border: 1, borderColor: 'divider', borderRadius: 1.5 }}>
                                  <IconTrash size={17} />
                                </IconButton>
                              </span>
                            </Tooltip>
                          )}
                        </Stack>
                      </Stack>
                    </Paper>

                    <Paper elevation={0} sx={{ p: 2.5, borderRadius: 2.5, border: 1, borderColor: 'divider', boxShadow: '0 2px 10px rgba(15, 23, 42, 0.04)', bgcolor: 'background.paper' }}>
                      <Grid container spacing={1.5}>
                        {Object.entries(grouped).map(([mod, perms]) => {
                          const activeInMod = perms.filter((p) => codeSet.has(p.code));
                          const hasAccess = activeInMod.length > 0;
                          return (
                            <Grid item xs={12} sm={6} key={mod}>
                              <Box
                                sx={{
                                  p: 1.75,
                                  borderRadius: 2,
                                  border: hasAccess ? '1px solid #CBD5E1' : '1px dashed #CBD5E1',
                                  borderLeft: hasAccess ? '4px solid #10B981' : '4px solid #CBD5E1',
                                  bgcolor: hasAccess ? '#FFFFFF' : '#F8FAFC',
                                  opacity: hasAccess ? 1 : 0.72,
                                  height: '100%',
                                }}
                              >
                                <Stack direction="row" justifyContent="space-between" alignItems="center" mb={1}>
                                  <Typography
                                    variant="caption"
                                    fontWeight={700}
                                    sx={{ textTransform: 'uppercase', letterSpacing: '0.04em', color: hasAccess ? '#0F172A' : '#64748B' }}
                                  >
                                    {mod}
                                  </Typography>
                                  <Chip
                                    size="small"
                                    label={`${activeInMod.length}/${perms.length}`}
                                    sx={{
                                      height: 20,
                                      fontSize: '0.68rem',
                                      fontWeight: 700,
                                      bgcolor:
                                        !hasAccess
                                          ? '#E2E8F0'
                                          : activeInMod.length === perms.length
                                            ? '#D1FAE5'
                                            : '#FEF3C7',
                                      color:
                                        !hasAccess
                                          ? '#475569'
                                          : activeInMod.length === perms.length
                                            ? '#047857'
                                            : '#B45309',
                                    }}
                                  />
                                </Stack>
                                <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                                  {perms.map((p) => {
                                    const granted = codeSet.has(p.code);
                                    return (
                                      <Chip
                                        key={p.code}
                                        size="small"
                                        label={p.name || p.code}
                                        sx={{
                                          fontSize: '0.7rem',
                                          height: 22,
                                          fontWeight: granted ? 600 : 400,
                                          bgcolor: granted ? '#ECFDF5' : '#F1F5F9',
                                          color: granted ? '#047857' : '#94A3B8',
                                          border: granted ? '1px solid #A7F3D0' : '1px dashed #CBD5E1',
                                          textDecoration: granted ? 'none' : 'line-through',
                                        }}
                                      />
                                    );
                                  })}
                                </Stack>
                              </Box>
                            </Grid>
                          );
                        })}
                      </Grid>
                    </Paper>
                  </Stack>
                );
              })()}
            </Grid>
          </Grid>
        )}

      <RoleFormDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        onSaved={() => {
          fetchData();
          setToast({
            open: true,
            message: selectedRole ? 'Role updated successfully.' : 'Custom role created successfully.',
            severity: 'success',
          });
        }}
        role={selectedRole}
        allPermissions={permissions}
        readOnly={!canManage}
      />

      <DeleteRoleDialog
        open={Boolean(deletingRole)}
        onClose={() => setDeletingRole(null)}
        onDeleted={() => {
          fetchData();
          setToast({ open: true, message: 'Role deleted successfully.', severity: 'success' });
        }}
        role={deletingRole}
      />

      <Snackbar
        open={toast.open}
        autoHideDuration={3500}
        onClose={() => setToast((prev) => ({ ...prev, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <Alert
          severity={toast.severity}
          variant="filled"
          onClose={() => setToast((prev) => ({ ...prev, open: false }))}
        >
          {toast.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}
