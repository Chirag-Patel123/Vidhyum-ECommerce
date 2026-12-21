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
  Tooltip,
  Typography,
} from '@mui/material';
import {
  IconEdit,
  IconEye,
  IconLock,
  IconPlus,
  IconRefresh,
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

  return (
    <Box>
      <DashboardCard
        title="Roles & Permissions"
        subtitle="Configure role-based access control and inspect module permissions"
        action={
          <Stack direction="row" spacing={1.2}>
            <Tooltip title="Refresh roles">
              <IconButton onClick={fetchData} size="small" sx={{ border: '1px solid #E5EAEF' }}>
                <IconRefresh size={18} />
              </IconButton>
            </Tooltip>
            {canManage && (
              <Button
                variant="contained"
                startIcon={<IconPlus size={18} />}
                onClick={handleOpenCreate}
                sx={{ borderRadius: '7px', textTransform: 'none', fontWeight: 600 }}
              >
                Create Custom Role
              </Button>
            )}
          </Stack>
        }
      >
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

        {loading ? (
          <Grid container spacing={2.5}>
            {Array.from({ length: 3 }).map((_, idx) => (
              <Grid item xs={12} md={4} key={idx}>
                <Skeleton variant="rounded" height={210} sx={{ borderRadius: '7px' }} />
              </Grid>
            ))}
          </Grid>
        ) : roles.length === 0 ? (
          <Typography variant="body1" color="text.secondary" align="center" sx={{ py: 5 }}>
            No roles found.
          </Typography>
        ) : (
          <Grid container spacing={2.5}>
            {roles.map((role) => {
              const codes = extractRolePermissionCodes(role);
              const chipStyle = getRoleChipStyle(role.slug || role.name);
              const userCount = role.user_count ?? 0;
              const deleteDisabled = role.is_system || userCount > 0;
              const deleteTooltip = role.is_system
                ? 'System roles cannot be deleted'
                : userCount > 0
                  ? 'Reassign users before deleting this role'
                  : 'Delete custom role';

              return (
                <Grid item xs={12} sm={6} lg={4} key={role.id}>
                  <Paper
                    variant="outlined"
                    sx={{
                      p: 2.5,
                      borderRadius: '7px',
                      borderColor: '#E5EAEF',
                      height: '100%',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      transition: 'box-shadow 0.2s ease',
                      '&:hover': { boxShadow: '0 9px 17.5px rgba(0, 0, 0, 0.05)' },
                    }}
                  >
                    <Box>
                      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
                        <Chip
                          icon={<IconShieldCheck size={15} />}
                          label={role.name}
                          size="small"
                          sx={{
                            fontWeight: 700,
                            bgcolor: chipStyle.bg,
                            color: chipStyle.color,
                            borderRadius: '6px',
                            '& .MuiChip-icon': { color: chipStyle.color },
                          }}
                        />

                        {role.is_system ? (
                          <Chip
                            icon={<IconLock size={13} />}
                            label="System"
                            size="small"
                            variant="outlined"
                            sx={{ fontSize: '0.72rem', borderColor: '#E5EAEF', color: '#5A6A85' }}
                          />
                        ) : (
                          <Chip
                            label="Custom"
                            size="small"
                            sx={{ fontSize: '0.72rem', bgcolor: '#FEF5E5', color: '#C78200', fontWeight: 600 }}
                          />
                        )}
                      </Stack>

                      <Typography variant="body2" color="#5A6A85" sx={{ mb: 2, minHeight: 40 }}>
                        {role.description || 'No description provided.'}
                      </Typography>

                      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mb: 2 }}>
                        {codes.slice(0, 5).map((code) => (
                          <Chip
                            key={code}
                            label={code}
                            size="small"
                            sx={{
                              fontSize: '0.72rem',
                              bgcolor: '#F8FAFC',
                              border: '1px solid #E5EAEF',
                              color: '#2A3547',
                            }}
                          />
                        ))}
                        {codes.length > 5 && (
                          <Chip
                            label={`+${codes.length - 5} more`}
                            size="small"
                            sx={{ fontSize: '0.72rem', bgcolor: '#ECF2FF', color: '#5D87FF', fontWeight: 600 }}
                          />
                        )}
                      </Stack>
                    </Box>

                    <Stack
                      direction="row"
                      justifyContent="space-between"
                      alignItems="center"
                      sx={{ pt: 1.5, borderTop: '1px solid #E5EAEF' }}
                    >
                      <Stack direction="row" spacing={0.75} alignItems="center" color="#5A6A85">
                        <IconUsers size={16} />
                        <Typography variant="caption" fontWeight={600}>
                          {userCount} {userCount === 1 ? 'user' : 'users'} · {codes.length} perms
                        </Typography>
                      </Stack>

                      <Stack direction="row" spacing={0.5}>
                        <Tooltip title={canManage ? 'Edit role & permissions' : 'View permissions'}>
                          <IconButton size="small" onClick={() => handleOpenRole(role)} sx={{ color: '#5D87FF' }}>
                            {canManage ? <IconEdit size={18} /> : <IconEye size={18} />}
                          </IconButton>
                        </Tooltip>

                        {canManage && (
                          <Tooltip title={deleteTooltip}>
                            <span>
                              <IconButton
                                size="small"
                                disabled={deleteDisabled}
                                onClick={() => setDeletingRole(role)}
                                sx={{ color: deleteDisabled ? 'text.disabled' : '#FA896B' }}
                              >
                                <IconTrash size={18} />
                              </IconButton>
                            </span>
                          </Tooltip>
                        )}
                      </Stack>
                    </Stack>
                  </Paper>
                </Grid>
              );
            })}
          </Grid>
        )}
      </DashboardCard>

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
