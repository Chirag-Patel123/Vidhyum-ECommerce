import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  FormControl,
  IconButton,
  InputAdornment,
  InputLabel,
  MenuItem,
  Select,
  Skeleton,
  Snackbar,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  IconDownload,
  IconEdit,
  IconHistory,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconTrash,
} from '@tabler/icons-react';
import { exportToCsv } from '@/shared/utils/exportCsv';
import UserSessionsDialog from '@/features/users/components/UserSessionsDialog';
import DashboardCard from '@/shared/components/DashboardCard';
import { useAuth } from '@/features/auth/context/AuthContext';
import rolesApi from '@/features/roles/api/roles.api';
import usersApi from '@/features/users/api/users.api';
import UserFormDialog from '@/features/users/components/UserFormDialog';
import AssignStaffDialog from '@/features/users/components/AssignStaffDialog';
import DeleteUserDialog from '@/features/users/components/DeleteUserDialog';
import {
  formatDate,
  getInitials,
  getRoleChipStyle,
  parseApiError,
  unwrapListResponse,
  useDebouncedValue,
} from '@/shared/rbac/rbacHelpers';

export default function UsersPage() {
  const { user: currentUser, hasPermission, hasRole } = useAuth();
  const isSuperadmin = hasRole('superadmin');
  const isAdmin = hasRole('admin');
  const canCreate = hasPermission('users.create');
  const canEdit = hasPermission('users.edit');
  const canDelete = hasPermission('users.delete');
  const isReadOnlyDirectory = !canCreate && !canEdit && !canDelete;

  const [users, setUsers] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filters & pagination
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput, 350);
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);

  // Dialog & toast state
  const [formOpen, setFormOpen] = useState(false);
  const [assignStaffOpen, setAssignStaffOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [deletingUser, setDeletingUser] = useState(null);
  const [sessionsUser, setSessionsUser] = useState(null);
  const [togglingUserId, setTogglingUserId] = useState(null);
  const [toast, setToast] = useState({ open: false, message: '', severity: 'success' });

  const showToast = (message, severity = 'success') => {
    setToast({ open: true, message, severity });
  };

  const fetchRoles = useCallback(async () => {
    try {
      const data = await rolesApi.list();
      setRoles(unwrapListResponse(data).items);
    } catch {
      // Role dropdown degrades gracefully if roles.view is restricted
    }
  }, []);

  const fetchUsers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await usersApi.list({
        page: page + 1,
        page_size: rowsPerPage,
        search: debouncedSearch.trim(),
        role: roleFilter,
        is_active: statusFilter,
      });
      const { items, count } = unwrapListResponse(data);
      setUsers(items);
      setTotalCount(count);
    } catch (err) {
      setError(parseApiError(err, 'Unable to load users.').message);
    } finally {
      setLoading(false);
    }
  }, [page, rowsPerPage, debouncedSearch, roleFilter, statusFilter]);

  useEffect(() => {
    fetchRoles();
  }, [fetchRoles]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  useEffect(() => {
    const onSync = (event) => {
      const cats = event?.detail?.categories || [];
      if (cats.some((c) => ["user_sync", "registration", "role_change"].includes(c))) {
        fetchUsers();
      }
    };
    window.addEventListener("frappe:sync", onSync);
    return () => window.removeEventListener("frappe:sync", onSync);
  }, [fetchUsers]);

  const handleToggleStatus = async (targetUser) => {
    if (!canEdit || targetUser.id === currentUser?.id) return;
    const nextStatus = !targetUser.is_active;
    setTogglingUserId(targetUser.id);
    try {
      await usersApi.updateStatus(targetUser.id, nextStatus);
      setUsers((prev) =>
        prev.map((u) => (u.id === targetUser.id ? { ...u, is_active: nextStatus } : u))
      );
      showToast(
        `${targetUser.full_name || targetUser.email} ${nextStatus ? 'activated' : 'deactivated'}.`
      );
    } catch (err) {
      showToast(parseApiError(err, 'Could not update user status.').message, 'error');
    } finally {
      setTogglingUserId(null);
    }
  };

  const handleOpenCreate = () => {
    setEditingUser(null);
    setFormOpen(true);
  };

  const handleOpenEdit = (targetUser) => {
    setEditingUser(targetUser);
    setFormOpen(true);
  };

  const handleResetFilters = () => {
    setSearchInput('');
    setRoleFilter('');
    setStatusFilter('');
    setPage(0);
  };

  return (
    <Box>
      <DashboardCard
        title="User Management"
        subtitle="Manage team accounts, assigned roles, and account status"
        action={
          <Stack direction="row" spacing={1.2}>
            <Tooltip title="Export users to CSV">
              <span>
                <Button
                  variant="outlined"
                  size="small"
                  startIcon={<IconDownload size={16} />}
                  disabled={users.length === 0}
                  onClick={() =>
                    exportToCsv('users_export.csv', users, [
                      { label: 'ID', key: 'id' },
                      { label: 'Full Name', key: 'full_name' },
                      { label: 'Username', key: 'username' },
                      { label: 'Email', key: 'email' },
                      { label: 'Department', key: 'department' },
                      { label: 'Role', value: (u) => u.role?.name || '' },
                      { label: 'Status', value: (u) => (u.is_active ? 'Active' : 'Inactive') },
                      { label: 'Joined', key: 'created_at' },
                    ])
                  }
                >
                  Export CSV
                </Button>
              </span>
            </Tooltip>
            <Tooltip title="Refresh users">
              <IconButton onClick={fetchUsers} size="small" sx={{ border: '1px solid #E5EAEF' }}>
                <IconRefresh size={18} />
              </IconButton>
            </Tooltip>
            {(isSuperadmin || isAdmin) && (
              <Button
                variant="outlined"
                onClick={() => setAssignStaffOpen(true)}
                sx={{ borderRadius: '7px', textTransform: 'none', fontWeight: 600 }}
              >
                Assign Role (OTP)
              </Button>
            )}
            {canCreate && (
              <Button
                variant="contained"
                startIcon={<IconPlus size={18} />}
                onClick={handleOpenCreate}
                sx={{ borderRadius: '7px', textTransform: 'none', fontWeight: 600 }}
              >
                Add User
              </Button>
            )}
          </Stack>
        }
      >
        {isReadOnlyDirectory && (
          <Alert severity="info" sx={{ mb: 2.5, borderRadius: '7px' }}>
            You have <strong>read-only directory access</strong>. Contact an Administrator to create, edit, or deactivate users.
          </Alert>
        )}

        {error && (
          <Alert severity="error" sx={{ mb: 2.5, borderRadius: '7px' }}>
            {error}
          </Alert>
        )}

        {/* Filter Toolbar */}
        <Stack
          direction={{ xs: 'column', md: 'row' }}
          spacing={2}
          sx={{ mb: 3 }}
          alignItems={{ md: 'center' }}
        >
          <TextField
            size="small"
            placeholder="Search by name or email..."
            value={searchInput}
            onChange={(e) => {
              setSearchInput(e.target.value);
              setPage(0);
            }}
            sx={{ minWidth: { md: 280 }, flex: 1 }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <IconSearch size={18} color="#5A6A85" />
                </InputAdornment>
              ),
            }}
          />

          <FormControl size="small" sx={{ minWidth: 160 }}>
            <InputLabel id="filter-role-label">Role</InputLabel>
            <Select
              labelId="filter-role-label"
              label="Role"
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value);
                setPage(0);
              }}
            >
              <MenuItem value="">All Roles</MenuItem>
              {roles.map((r) => (
                <MenuItem key={r.id} value={r.slug}>
                  {r.name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <FormControl size="small" sx={{ minWidth: 150 }}>
            <InputLabel id="filter-status-label">Status</InputLabel>
            <Select
              labelId="filter-status-label"
              label="Status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(0);
              }}
            >
              <MenuItem value="">All Statuses</MenuItem>
              <MenuItem value="true">Active</MenuItem>
              <MenuItem value="false">Inactive</MenuItem>
            </Select>
          </FormControl>

          {(searchInput || roleFilter || statusFilter) && (
            <Button variant="text" color="inherit" onClick={handleResetFilters} size="small">
              Clear
            </Button>
          )}
        </Stack>

        {/* Users Table */}
        <TableContainer>
          <Table sx={{ minWidth: 720 }}>
            <TableHead>
              <TableRow sx={{ '& th': { fontWeight: 600, color: '#2A3547', borderColor: '#E5EAEF' } }}>
                <TableCell>User</TableCell>
                <TableCell>Department</TableCell>
                <TableCell>Role</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Joined</TableCell>
                {(canEdit || canDelete) && <TableCell align="right">Actions</TableCell>}
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <TableRow key={idx}>
                    <TableCell colSpan={canEdit || canDelete ? 6 : 5}>
                      <Skeleton height={44} />
                    </TableCell>
                  </TableRow>
                ))
              ) : users.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={canEdit || canDelete ? 6 : 5} align="center" sx={{ py: 5 }}>
                    <Typography variant="body1" color="text.secondary">
                      No users match the current filters.
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : (
                users.map((row) => {
                  const roleStyle = getRoleChipStyle(row.role?.slug || row.role?.name);
                  const isSelf = row.id === currentUser?.id;
                  const targetIsSuperadmin = row.role?.slug === 'superadmin';
                  const targetIsAdmin = row.role?.slug === 'admin';
                  const hierarchyLocked = (targetIsSuperadmin || targetIsAdmin) && !isSuperadmin;
                  const editLocked = hierarchyLocked || isSelf;
                  const lockedTargetLabel = targetIsSuperadmin ? 'a Superadmin' : 'an Admin';

                  return (
                    <TableRow
                      key={row.id}
                      hover
                      sx={{ '& td': { borderColor: '#E5EAEF' } }}
                    >
                      <TableCell>
                        <Stack direction="row" spacing={1.5} alignItems="center">
                          <Avatar
                            src={row.avatar_url || undefined}
                            sx={{
                              width: 38,
                              height: 38,
                              bgcolor: '#ECF2FF',
                              color: '#5D87FF',
                              fontWeight: 700,
                              fontSize: '0.875rem',
                            }}
                          >
                            {getInitials(row.full_name, row.email)}
                          </Avatar>
                          <Box>
                            <Stack direction="row" spacing={0.75} alignItems="center">
                              <Typography variant="subtitle2" fontWeight={600} color="#2A3547">
                                {row.full_name || 'Unnamed User'}
                              </Typography>
                              {isSelf && (
                                <Chip
                                  label="You"
                                  size="small"
                                  sx={{ height: 20, fontSize: '0.7rem', bgcolor: '#ECF2FF', color: '#5D87FF' }}
                                />
                              )}
                            </Stack>
                            <Typography variant="caption" color="#5A6A85">
                              {row.email}
                            </Typography>
                          </Box>
                        </Stack>
                      </TableCell>

                      <TableCell>
                        <Typography variant="body2" color="#5A6A85">
                          {row.department || '—'}
                        </Typography>
                      </TableCell>

                      <TableCell>
                        <Chip
                          label={row.role?.name || 'Unassigned'}
                          size="small"
                          sx={{
                            fontWeight: 600,
                            bgcolor: roleStyle.bg,
                            color: roleStyle.color,
                            borderRadius: '6px',
                          }}
                        />
                      </TableCell>

                      <TableCell>
                        {canEdit ? (
                          <Tooltip
                            title={
                              isSelf
                                ? 'You cannot deactivate your own account'
                                : hierarchyLocked
                                  ? `Only a Superadmin can change ${lockedTargetLabel} status`
                                  : 'Toggle active status'
                            }
                          >
                            <span>
                              <Stack direction="row" spacing={1} alignItems="center">
                                <Switch
                                  size="small"
                                  checked={Boolean(row.is_active)}
                                  disabled={isSelf || hierarchyLocked || togglingUserId === row.id}
                                  onChange={() => handleToggleStatus(row)}
                                  color="primary"
                                />
                                <Typography variant="caption" color={row.is_active ? '#0F9D84' : '#FA896B'} fontWeight={600}>
                                  {row.is_active ? 'Active' : 'Inactive'}
                                </Typography>
                              </Stack>
                            </span>
                          </Tooltip>
                        ) : (
                          <Chip
                            label={row.is_active ? 'Active' : 'Inactive'}
                            size="small"
                            sx={{
                              fontWeight: 600,
                              bgcolor: row.is_active ? '#E6FFFA' : '#FDEDE8',
                              color: row.is_active ? '#0F9D84' : '#FA896B',
                              borderRadius: '6px',
                            }}
                          />
                        )}
                      </TableCell>

                      <TableCell>
                        <Typography variant="body2" color="#5A6A85">
                          {formatDate(row.created_at)}
                        </Typography>
                      </TableCell>

                      {(canEdit || canDelete) && (
                        <TableCell align="right">
                          <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                            {(isSuperadmin || isAdmin) && (
                              <Tooltip title="Session history & force logout">
                                <IconButton
                                  size="small"
                                  onClick={() => setSessionsUser(row)}
                                  sx={{ color: '#49BEFF' }}
                                >
                                  <IconHistory size={18} />
                                </IconButton>
                              </Tooltip>
                            )}
                            {canEdit && (
                              <Tooltip
                                title={
                                  isSelf
                                    ? 'Edit your details from My Profile'
                                    : hierarchyLocked
                                      ? `Only a Superadmin can edit ${lockedTargetLabel}`
                                      : 'Edit user'
                                }
                              >
                                <span>
                                  <IconButton
                                    size="small"
                                    disabled={editLocked}
                                    onClick={() => handleOpenEdit(row)}
                                    sx={{ color: editLocked ? 'text.disabled' : '#5D87FF' }}
                                  >
                                    <IconEdit size={18} />
                                  </IconButton>
                                </span>
                              </Tooltip>
                            )}
                            {canDelete && (
                              <Tooltip
                                title={
                                  isSelf
                                    ? 'You cannot delete your own account'
                                    : hierarchyLocked
                                      ? `Only a Superadmin can delete ${lockedTargetLabel}`
                                      : 'Delete user'
                                }
                              >
                                <span>
                                  <IconButton
                                    size="small"
                                    disabled={isSelf || hierarchyLocked}
                                    onClick={() => setDeletingUser(row)}
                                    sx={{ color: isSelf || hierarchyLocked ? 'text.disabled' : '#FA896B' }}
                                  >
                                    <IconTrash size={18} />
                                  </IconButton>
                                </span>
                              </Tooltip>
                            )}
                          </Stack>
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </TableContainer>

        <TablePagination
          component="div"
          count={totalCount}
          page={page}
          onPageChange={(_, nextPage) => setPage(nextPage)}
          rowsPerPage={rowsPerPage}
          onRowsPerPageChange={(e) => {
            setRowsPerPage(parseInt(e.target.value, 10));
            setPage(0);
          }}
          rowsPerPageOptions={[5, 10, 25]}
        />
      </DashboardCard>

      <UserFormDialog
        open={formOpen}
        onClose={() => setFormOpen(false)}
        onSaved={() => {
          fetchUsers();
          showToast(editingUser ? 'User updated successfully.' : 'User created successfully.');
        }}
        user={editingUser}
        roles={roles}
        currentUserId={currentUser?.id}
        isSuperadmin={isSuperadmin}
      />

      <DeleteUserDialog
        open={Boolean(deletingUser)}
        onClose={() => setDeletingUser(null)}
        onDeleted={() => {
          fetchUsers();
          showToast('User deleted successfully.');
        }}
        user={deletingUser}
      />

      <AssignStaffDialog
        open={assignStaffOpen}
        onClose={() => setAssignStaffOpen(false)}
        onAssigned={(msg) => {
          fetchUsers();
          showToast(msg);
        }}
        roles={roles}
        isSuperadmin={isSuperadmin}
        currentUserId={currentUser?.id}
      />

      <UserSessionsDialog
        open={Boolean(sessionsUser)}
        onClose={() => setSessionsUser(null)}
        user={sessionsUser}
        isSuperadmin={isSuperadmin}
        onRevoked={(msg) => showToast(msg)}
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
