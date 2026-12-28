import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Drawer,
  Divider,
  FormControl,
  IconButton,
  InputAdornment,
  InputLabel,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Select,
  Skeleton,
  Snackbar,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  TableSortLabel,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  IconChecks,
  IconDotsVertical,
  IconDownload,
  IconEdit,
  IconHistory,
  IconKey,
  IconLock,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconShield,
  IconTrash,
  IconUserCheck,
  IconUserOff,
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
import InviteDialog from '@/features/users/components/InviteDialog';
import {
  formatDate,
  getInitials,
  getRoleChipStyle,
  parseApiError,
  unwrapListResponse,
  useDebouncedValue,
} from '@/shared/rbac/rbacHelpers';

const formatLastSeen = (value) => {
  if (!value) return 'Never';
  const ts = new Date(value).getTime();
  if (Number.isNaN(ts)) return 'Never';
  const diffSec = Math.floor((Date.now() - ts) / 1000);
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return formatDate(value);
};

export default function UsersPage({ mode = 'all' }) {
  const isStaffView = mode === 'staff';
  const isBuyersView = mode === 'buyers';
  const { user: currentUser, hasPermission, hasRole } = useAuth();
  const isSuperadmin = hasRole('superadmin');
  const isAdmin = hasRole('admin');
  const canCreate = hasPermission('users.create');
  const canEdit = hasPermission('users.edit');
  const canDelete = hasPermission('users.delete');
  const canInvite = hasPermission('users.invite');
  const [inviteOpen, setInviteOpen] = useState(false);
  const isReadOnlyDirectory = !canCreate && !canEdit && !canDelete;

  const [users, setUsers] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filters, sorting & pagination
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput, 350);
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sortBy, setSortBy] = useState('created_at');
  const [sortDir, setSortDir] = useState('desc');
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);

  // Bulk selection state
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkRoleId, setBulkRoleId] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkConfirm, setBulkConfirm] = useState(null);

  // Dialog & toast state
  const [formOpen, setFormOpen] = useState(false);
  const [assignStaffOpen, setAssignStaffOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [deletingUser, setDeletingUser] = useState(null);
  const [sessionsUser, setSessionsUser] = useState(null);
  const [togglingUserId, setTogglingUserId] = useState(null);
  const [actionMenuAnchor, setActionMenuAnchor] = useState(null);
  const [actionMenuUser, setActionMenuUser] = useState(null);
  const [roleDialogUser, setRoleDialogUser] = useState(null);
  const [roleDialogValue, setRoleDialogValue] = useState('');
  const [roleDialogSaving, setRoleDialogSaving] = useState(false);
  const [resetPwUser, setResetPwUser] = useState(null);
  const [resetPwValue, setResetPwValue] = useState('');
  const [resetPwConfirm, setResetPwConfirm] = useState('');
  const [resetPwSaving, setResetPwSaving] = useState(false);
  const [toast, setToast] = useState({ open: false, message: '', severity: 'success' });

  const openActionMenu = (event, row) => {
    setActionMenuAnchor(event.currentTarget);
    setActionMenuUser(row);
  };

  const closeActionMenu = () => {
    setActionMenuAnchor(null);
    setActionMenuUser(null);
  };

  const openRoleDialog = (targetUser) => {
    closeActionMenu();
    setRoleDialogUser(targetUser);
    setRoleDialogValue(targetUser?.role?.id || '');
  };

  const handleSaveRoleDialog = async () => {
    if (!roleDialogUser || !roleDialogValue) return;
    setRoleDialogSaving(true);
    try {
      await usersApi.assignRole(roleDialogUser.id, roleDialogValue);
      const roleName = roles.find((r) => String(r.id) === String(roleDialogValue))?.name || 'new role';
      showToast(`Role for ${roleDialogUser.full_name || roleDialogUser.email} changed to ${roleName}.`);
      setRoleDialogUser(null);
      await fetchUsers();
    } catch (err) {
      showToast(parseApiError(err, 'Could not change user role.').message, 'error');
    } finally {
      setRoleDialogSaving(false);
    }
  };

  const handleResetPassword = (targetUser) => {
    if (!targetUser) return;
    closeActionMenu();
    setResetPwUser(targetUser);
    setResetPwValue('');
    setResetPwConfirm('');
  };

  const handleSaveResetPassword = async () => {
    if (!resetPwUser) return;
    if (resetPwValue.length < 8) {
      showToast('Password must be at least 8 characters.', 'error');
      return;
    }
    if (resetPwValue !== resetPwConfirm) {
      showToast('Passwords do not match.', 'error');
      return;
    }
    setResetPwSaving(true);
    try {
      await usersApi.update(resetPwUser.id, { password: resetPwValue });
      showToast(`Password reset for ${resetPwUser.full_name || resetPwUser.email}.`);
      setResetPwUser(null);
    } catch (err) {
      showToast(parseApiError(err, 'Could not reset password.').message, 'error');
    } finally {
      setResetPwSaving(false);
    }
  };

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
      const sortField = sortBy === 'role' ? 'role__name' : sortBy;
      const ordering = `${sortDir === 'desc' ? '-' : ''}${sortField}`;
      const params = {
        page: page + 1,
        page_size: rowsPerPage,
        search: debouncedSearch.trim(),
        role: isBuyersView ? 'buyer' : roleFilter,
        is_active: statusFilter,
        ordering,
      };
      if (isStaffView && !roleFilter) {
        params.exclude_role = 'buyer';
      }
      const data = await usersApi.list(params);
      const { items, count } = unwrapListResponse(data);
      setUsers(items);
      setTotalCount(count);
    } catch (err) {
      setError(parseApiError(err, 'Unable to load users.').message);
    } finally {
      setLoading(false);
    }
  }, [page, rowsPerPage, debouncedSearch, roleFilter, statusFilter, sortBy, sortDir, isStaffView, isBuyersView]);

  useEffect(() => {
    setPage(0);
    setRoleFilter('');
    setStatusFilter('');
    setSearchInput('');
    setSelectedIds([]);
  }, [mode]);

  useEffect(() => {
    fetchRoles();
  }, [fetchRoles]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  // Clear bulk selection whenever page, filters, search, or sorting change
  useEffect(() => {
    setSelectedIds([]);
  }, [page, rowsPerPage, debouncedSearch, roleFilter, statusFilter, sortBy, sortDir]);

  useEffect(() => {
    const onSync = (event) => {
      const cats = event?.detail?.categories || [];
      if (cats.some((c) => ["user_sync", "registration", "role_change"].includes(c))) {
        fetchUsers();
      }
    };
    window.addEventListener("data:sync", onSync);
    return () => window.removeEventListener("data:sync", onSync);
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

  const handleSort = (field) => {
    if (sortBy === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortDir('asc');
    }
    setPage(0);
  };

  // Server-side sorting is handled via the `ordering` query param
  const sortedUsers = users;

  const isRowLocked = useCallback(
    (row) => {
      const isSelf = row.id === currentUser?.id;
      const targetIsSuperadmin = row.role?.slug === 'superadmin';
      const targetIsAdmin = row.role?.slug === 'admin';
      return isSelf || ((targetIsSuperadmin || targetIsAdmin) && !isSuperadmin);
    },
    [currentUser?.id, isSuperadmin]
  );

  const selectableIds = useMemo(
    () => (canEdit ? sortedUsers.filter((u) => !isRowLocked(u)).map((u) => u.id) : []),
    [canEdit, sortedUsers, isRowLocked]
  );

  const allSelected =
    selectableIds.length > 0 && selectableIds.every((id) => selectedIds.includes(id));
  const someSelected =
    selectableIds.some((id) => selectedIds.includes(id)) && !allSelected;

  const handleToggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds([]);
      setSelectMode(false);
    } else {
      setSelectedIds(selectableIds);
    }
  };

  const handleToggleSelectRow = (id) => {
    setSelectedIds((prev) => {
      const next = prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id];
      if (next.length === 0) setSelectMode(false);
      return next;
    });
  };

  const handleBulkStatus = async (isActive) => {
    if (!selectedIds.length) return;
    setBulkBusy(true);
    try {
      await Promise.all(selectedIds.map((id) => usersApi.updateStatus(id, isActive)));
      showToast(
        `${selectedIds.length} user(s) ${isActive ? 'activated' : 'deactivated'}.`
      );
      setSelectedIds([]);
      await fetchUsers();
    } catch (err) {
      showToast(parseApiError(err, 'Bulk status update failed.').message, 'error');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkChangeRole = async () => {
    if (!selectedIds.length || !bulkRoleId) return;
    setBulkBusy(true);
    try {
      await Promise.all(selectedIds.map((id) => usersApi.update(id, { role_id: bulkRoleId })));
      const targetRole = roles.find((r) => String(r.id) === String(bulkRoleId));
      showToast(
        `Updated role to ${targetRole?.name || 'selected role'} for ${selectedIds.length} user(s).`
      );
      setSelectedIds([]);
      setBulkRoleId('');
      await fetchUsers();
    } catch (err) {
      showToast(parseApiError(err, 'Bulk role update failed.').message, 'error');
    } finally {
      setBulkBusy(false);
    }
  };

  const executeBulkAction = async () => {
    if (!bulkConfirm) return;
    const { type } = bulkConfirm;
    setBulkConfirm(null);
    if (type === 'activate') {
      await handleBulkStatus(true);
    } else if (type === 'deactivate') {
      await handleBulkStatus(false);
    } else if (type === 'role') {
      await handleBulkChangeRole();
    }
  };

  const assignableRoles = useMemo(
    () =>
      isSuperadmin
        ? roles
        : roles.filter((r) => !['superadmin', 'admin'].includes(r.slug)),
    [roles, isSuperadmin]
  );

  const colSpanCount = (canEdit && selectMode ? 1 : 0) + 6 + (canEdit || canDelete ? 1 : 0);

  return (
    <Box>
      <InviteDialog open={inviteOpen} onClose={() => setInviteOpen(false)} />
      <DashboardCard
        title={isBuyersView ? 'Buyers' : isStaffView ? 'Staff' : 'User Management'}
        subtitle={
          isBuyersView
            ? 'Manage buyer storefront accounts and account status'
            : isStaffView
              ? 'Manage internal team accounts, assigned roles, and account status'
              : 'Manage team accounts, assigned roles, and account status'
        }
        action={
          <Stack direction="row" spacing={1.2}>
            <Tooltip
              title={
                selectedIds.length > 0
                  ? `Export ${selectedIds.length} selected user(s) to CSV`
                  : 'Export users to CSV'
              }
            >
              <span>
                <Button
                  variant="outlined"
                  size="small"
                  startIcon={<IconDownload size={16} />}
                  disabled={users.length === 0}
                  onClick={() => {
                    const rowsToExport =
                      selectedIds.length > 0
                        ? users.filter((u) => selectedIds.includes(u.id))
                        : users;
                    const fileName =
                      selectedIds.length > 0
                        ? `users_selected_${rowsToExport.length}.csv`
                        : 'users_export.csv';
                    exportToCsv(fileName, rowsToExport, [
                      { label: 'ID', key: 'id' },
                      { label: 'Full Name', key: 'full_name' },
                      { label: 'Username', key: 'username' },
                      { label: 'Email', key: 'email' },
                      { label: 'Department', key: 'department' },
                      { label: 'Role', value: (u) => u.role?.name || '' },
                      { label: 'Status', value: (u) => (u.is_active ? 'Active' : 'Inactive') },
                      { label: 'Last Seen', value: (u) => u.last_login || '' },
                      { label: 'Joined', key: 'created_at' },
                    ]);
                  }}
                >
                  {selectedIds.length > 0 ? `Export CSV (${selectedIds.length})` : 'Export CSV'}
                </Button>
              </span>
            </Tooltip>
            <Button
              variant="outlined"
              size="small"
              startIcon={<IconRefresh size={16} />}
              onClick={fetchUsers}
            >
              Refresh
            </Button>
            {canInvite && !isBuyersView && (
              <Button variant="outlined" onClick={() => setInviteOpen(true)} sx={{ borderRadius: '7px', textTransform: 'none', fontWeight: 600 }}>
                Invite Staff
              </Button>
            )}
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

        {/* Quick Filter Chips */}
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mb: 2 }}>
          {(isBuyersView
            ? [
                { label: 'All', role: '', status: '' },
                { label: 'Active', role: '', status: 'true' },
                { label: 'Inactive', role: '', status: 'false' },
              ]
            : isStaffView
              ? [
                  { label: 'All', role: '', status: '' },
                  { label: 'Active', role: '', status: 'true' },
                  { label: 'Inactive', role: '', status: 'false' },
                  { label: 'Pending Staff', role: 'staff', status: '' },
                ]
              : [
                  { label: 'All', role: '', status: '' },
                  { label: 'Active', role: '', status: 'true' },
                  { label: 'Inactive', role: '', status: 'false' },
                  { label: 'Pending Staff', role: 'staff', status: '' },
                  { label: 'Buyers', role: 'buyer', status: '' },
                ]
          ).map((preset) => {
            const isSelected = roleFilter === preset.role && statusFilter === preset.status;
            return (
              <Chip
                key={preset.label}
                label={preset.label}
                size="small"
                clickable
                color={isSelected ? 'primary' : 'default'}
                variant={isSelected ? 'filled' : 'outlined'}
                onClick={() => {
                  setRoleFilter(preset.role);
                  setStatusFilter(preset.status);
                  setPage(0);
                }}
                sx={{ fontWeight: 600, borderRadius: '7px' }}
              />
            );
          })}
        </Stack>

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

        {/* Bulk Actions Bar */}
        {canEdit && selectMode && (
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={1.5}
            alignItems={{ sm: 'center' }}
            justifyContent="space-between"
            sx={{
              mb: 2,
              px: 2,
              py: 1.25,
              borderRadius: '8px',
              bgcolor: '#EEF3FF',
              border: '1px solid #C9DBFF',
            }}
          >
            <Stack direction="row" spacing={1.25} alignItems="center">
              <Typography variant="subtitle2" fontWeight={600} color="#2A3547">
                {selectedIds.length} of {selectableIds.length} editable user{selectableIds.length === 1 ? '' : 's'} selected
              </Typography>
              {selectedIds.length < selectableIds.length && (
                <Button
                  size="small"
                  variant="text"
                  onClick={() => setSelectedIds(selectableIds)}
                  sx={{ textTransform: 'none', fontWeight: 600, p: 0, minWidth: 'auto' }}
                >
                  Select all on page
                </Button>
              )}
              {sortedUsers.length > selectableIds.length && (
                <Typography variant="caption" color="text.secondary">
                  ({sortedUsers.length - selectableIds.length} locked)
                </Typography>
              )}
            </Stack>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="center">
              <FormControl size="small" sx={{ minWidth: 160, bgcolor: '#fff' }}>
                <InputLabel id="bulk-role-label">Change Role</InputLabel>
                <Select
                  labelId="bulk-role-label"
                  label="Change Role"
                  value={bulkRoleId}
                  onChange={(e) => setBulkRoleId(e.target.value)}
                  disabled={bulkBusy || selectedIds.length === 0}
                >
                  {assignableRoles.map((r) => (
                    <MenuItem key={r.id} value={r.id}>
                      {r.name}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <Button
                variant="contained"
                size="small"
                disabled={!bulkRoleId || bulkBusy || selectedIds.length === 0}
                onClick={() => {
                  const targetRole = roles.find((r) => String(r.id) === String(bulkRoleId));
                  setBulkConfirm({
                    type: 'role',
                    title: 'Confirm Bulk Role Change',
                    message: `Change role to "${targetRole?.name || 'selected role'}" for ${selectedIds.length} selected user(s)?`,
                    confirmLabel: 'Apply Role',
                    color: 'primary',
                  });
                }}
                sx={{ textTransform: 'none', fontWeight: 600 }}
              >
                Apply Role
              </Button>
              <Button
                variant="outlined"
                color="success"
                size="small"
                disabled={bulkBusy || selectedIds.length === 0}
                onClick={() =>
                  setBulkConfirm({
                    type: 'activate',
                    title: 'Confirm Bulk Activation',
                    message: `Activate ${selectedIds.length} selected user(s)? They will be able to sign in immediately.`,
                    confirmLabel: 'Activate Users',
                    color: 'success',
                  })
                }
                sx={{ textTransform: 'none', fontWeight: 600 }}
              >
                Activate
              </Button>
              <Button
                variant="outlined"
                color="error"
                size="small"
                disabled={bulkBusy || selectedIds.length === 0}
                onClick={() =>
                  setBulkConfirm({
                    type: 'deactivate',
                    title: 'Confirm Bulk Deactivation',
                    message: `Deactivate ${selectedIds.length} selected user(s)? They will no longer be able to sign in.`,
                    confirmLabel: 'Deactivate Users',
                    color: 'error',
                  })
                }
                sx={{ textTransform: 'none', fontWeight: 600 }}
              >
                Deactivate
              </Button>
              <Button
                variant="text"
                color="inherit"
                size="small"
                disabled={bulkBusy || selectedIds.length === 0}
                onClick={() => {
                  setSelectedIds([]);
                  setSelectMode(false);
                }}
              >
                Cancel
              </Button>
            </Stack>
          </Stack>
        )}

        {/* Users Table */}
        <TableContainer sx={{ maxHeight: 540, overflowY: 'auto', border: '1px solid #E5EAEF', borderRadius: '8px' }}>
          <Table stickyHeader sx={{ minWidth: 720 }}>
            <TableHead>
              <TableRow
                sx={{
                  '& th': {
                    fontWeight: 600,
                    color: 'text.primary',
                    bgcolor: 'background.default',
                    borderColor: '#E5EAEF',
                    zIndex: 2,
                  },
                }}
              >
                {canEdit && selectMode && (
                  <TableCell padding="checkbox">
                    <Tooltip
                      title={
                        selectableIds.length === 0
                          ? 'No editable users on this page'
                          : allSelected
                            ? 'Clear selection'
                            : `Select all ${selectableIds.length} editable user(s) on this page`
                      }
                    >
                      <span>
                        <Checkbox
                          size="small"
                          checked={allSelected}
                          indeterminate={someSelected}
                          disabled={selectableIds.length === 0}
                          onChange={handleToggleSelectAll}
                          inputProps={{ 'aria-label': 'Select all editable users on this page' }}
                        />
                      </span>
                    </Tooltip>
                  </TableCell>
                )}
                <TableCell sortDirection={sortBy === 'full_name' ? sortDir : false}>
                  <TableSortLabel
                    active={sortBy === 'full_name'}
                    direction={sortBy === 'full_name' ? sortDir : 'asc'}
                    onClick={() => handleSort('full_name')}
                  >
                    User
                  </TableSortLabel>
                </TableCell>
                <TableCell sortDirection={sortBy === 'department' ? sortDir : false}>
                  <TableSortLabel
                    active={sortBy === 'department'}
                    direction={sortBy === 'department' ? sortDir : 'asc'}
                    onClick={() => handleSort('department')}
                  >
                    Department
                  </TableSortLabel>
                </TableCell>
                <TableCell sortDirection={sortBy === 'role' ? sortDir : false}>
                  <TableSortLabel
                    active={sortBy === 'role'}
                    direction={sortBy === 'role' ? sortDir : 'asc'}
                    onClick={() => handleSort('role')}
                  >
                    Role
                  </TableSortLabel>
                </TableCell>
                <TableCell>Status</TableCell>
                <TableCell sortDirection={sortBy === 'last_login' ? sortDir : false}>
                  <TableSortLabel
                    active={sortBy === 'last_login'}
                    direction={sortBy === 'last_login' ? sortDir : 'asc'}
                    onClick={() => handleSort('last_login')}
                  >
                    Last Seen
                  </TableSortLabel>
                </TableCell>
                <TableCell sortDirection={sortBy === 'created_at' ? sortDir : false}>
                  <TableSortLabel
                    active={sortBy === 'created_at'}
                    direction={sortBy === 'created_at' ? sortDir : 'asc'}
                    onClick={() => handleSort('created_at')}
                  >
                    Joined
                  </TableSortLabel>
                </TableCell>
                {(canEdit || canDelete) && <TableCell align="right">Actions</TableCell>}
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <TableRow key={idx}>
                    <TableCell colSpan={colSpanCount}>
                      <Skeleton height={44} />
                    </TableCell>
                  </TableRow>
                ))
              ) : sortedUsers.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={colSpanCount} align="center" sx={{ py: 5 }}>
                    <Typography variant="body1" color="text.secondary" sx={{ mb: 1.5 }}>
                      No users match the current filters.
                    </Typography>
                    {(searchInput || roleFilter || statusFilter) && (
                      <Button
                        variant="outlined"
                        size="small"
                        onClick={handleResetFilters}
                        sx={{ textTransform: 'none', fontWeight: 600 }}
                      >
                        Clear filters
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ) : (
                sortedUsers.map((row) => {
                  const roleStyle = getRoleChipStyle(row.role?.slug || row.role?.name);
                  const isSelf = row.id === currentUser?.id;
                  const targetIsSuperadmin = row.role?.slug === 'superadmin';
                  const targetIsAdmin = row.role?.slug === 'admin';
                  const hierarchyLocked = (targetIsSuperadmin || targetIsAdmin) && !isSuperadmin;
                  const editLocked = hierarchyLocked || isSelf;
                  const lockedTargetLabel = targetIsSuperadmin ? 'a Superadmin' : 'an Admin';
                  const isSelected = selectedIds.includes(row.id);

                  return (
                    <TableRow
                      key={row.id}
                      hover
                      selected={isSelected}
                      sx={{
                        transition: 'background-color 150ms ease',
                        '& td': { borderColor: '#E5EAEF' },
                        '&:hover': { bgcolor: '#F4F7FF !important' },
                        '&.Mui-selected': { bgcolor: '#EEF3FF' },
                        '&.Mui-selected:hover': { bgcolor: '#E5EEFF !important' },
                      }}
                    >
                      {canEdit && selectMode && (
                        <TableCell padding="checkbox">
                          <Checkbox
                            size="small"
                            checked={isSelected}
                            disabled={editLocked}
                            onChange={() => handleToggleSelectRow(row.id)}
                            inputProps={{ 'aria-label': `Select ${row.full_name || row.email}` }}
                          />
                        </TableCell>
                      )}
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
                              {hierarchyLocked && (
                                <Tooltip title={`Locked — only a Superadmin can modify ${lockedTargetLabel}`}>
                                  <Box component="span" sx={{ display: 'inline-flex', color: 'text.disabled' }}>
                                    <IconLock size={14} />
                                  </Box>
                                </Tooltip>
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
                      </TableCell>

                      <TableCell>
                        <Tooltip title={row.last_login ? new Date(row.last_login).toLocaleString() : 'Never logged in'}>
                          <Typography variant="body2" color={row.last_login ? '#5A6A85' : 'text.disabled'}>
                            {formatLastSeen(row.last_login)}
                          </Typography>
                        </Tooltip>
                      </TableCell>

                      <TableCell>
                        <Typography variant="body2" color="#5A6A85">
                          {formatDate(row.created_at)}
                        </Typography>
                      </TableCell>

                      {(canEdit || canDelete) && (
                        <TableCell align="right">
                          <Tooltip title="More actions">
                            <IconButton
                              size="small"
                              aria-label={`Actions for ${row.full_name || row.email}`}
                              onClick={(e) => openActionMenu(e, row)}
                              sx={{
                                color: '#5A6A85',
                                '&:hover': { bgcolor: '#ECF2FF', color: '#5D87FF' },
                              }}
                            >
                              <IconDotsVertical size={18} />
                            </IconButton>
                          </Tooltip>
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
        canDelete={canDelete}
        onDelete={(u) => setDeletingUser(u)}
        onPasswordReset={(msg) => showToast(msg)}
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

      <Menu
        anchorEl={actionMenuAnchor}
        open={Boolean(actionMenuAnchor && actionMenuUser)}
        onClose={closeActionMenu}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{
          paper: {
            elevation: 3,
            sx: { minWidth: 210, borderRadius: '10px', border: '1px solid #E5EAEF', py: 0.5 },
          },
        }}
      >
        {actionMenuUser && (() => {
          const isSelf = actionMenuUser.id === currentUser?.id;
          const targetIsSuperadmin = actionMenuUser.role?.slug === 'superadmin';
          const targetIsAdmin = actionMenuUser.role?.slug === 'admin';
          const hierarchyLocked = (targetIsSuperadmin || targetIsAdmin) && !isSuperadmin;
          const locked = isSelf || hierarchyLocked;

          return [
            canEdit && (
              <MenuItem
                key="select"
                disabled={locked}
                onClick={() => {
                  const target = actionMenuUser;
                  closeActionMenu();
                  setSelectMode(true);
                  setSelectedIds((prev) =>
                    prev.includes(target.id) ? prev : [...prev, target.id]
                  );
                }}
              >
                <ListItemIcon>
                  <IconChecks size={17} color={locked ? undefined : '#5D87FF'} />
                </ListItemIcon>
                <ListItemText primary="Select user" />
              </MenuItem>
            ),
            canEdit && (
              <MenuItem
                key="manage"
                disabled={locked}
                onClick={() => {
                  const target = actionMenuUser;
                  closeActionMenu();
                  handleOpenEdit(target);
                }}
              >
                <ListItemIcon>
                  <IconEdit size={17} color={locked ? undefined : '#5D87FF'} />
                </ListItemIcon>
                <ListItemText primary="Manage user" />
              </MenuItem>
            ),
            (isSuperadmin || isAdmin) && (
              <MenuItem
                key="sessions"
                onClick={() => {
                  const target = actionMenuUser;
                  closeActionMenu();
                  setSessionsUser(target);
                }}
              >
                <ListItemIcon>
                  <IconHistory size={17} color="#49BEFF" />
                </ListItemIcon>
                <ListItemText primary="Session history" />
              </MenuItem>
            ),
            canEdit && (
              <MenuItem
                key="toggle"
                disabled={locked || togglingUserId === actionMenuUser.id}
                onClick={() => {
                  const target = actionMenuUser;
                  closeActionMenu();
                  handleToggleStatus(target);
                }}
              >
                <ListItemIcon>
                  {actionMenuUser.is_active ? (
                    <IconUserOff size={17} color={locked ? undefined : '#FA896B'} />
                  ) : (
                    <IconUserCheck size={17} color={locked ? undefined : '#0F9D84'} />
                  )}
                </ListItemIcon>
                <ListItemText primary={actionMenuUser.is_active ? 'Deactivate' : 'Activate'} />
              </MenuItem>
            ),
          ];
        })()}
      </Menu>

      <Drawer
        anchor="right"
        open={Boolean(bulkConfirm)}
        onClose={() => setBulkConfirm(null)}
        PaperProps={{ sx: { width: { xs: '100%', sm: 400 }, display: 'flex', flexDirection: 'column' } }}
      >
        <Box sx={{ px: 3, py: 2, borderBottom: 1, borderColor: 'divider', fontWeight: 700, fontSize: '1.1rem' }}>
          {bulkConfirm?.title}
        </Box>
        <Box sx={{ p: 3, flexGrow: 1, overflowY: 'auto' }}>
          <Typography variant="body2" color="text.secondary">
            {bulkConfirm?.message}
          </Typography>
        </Box>
        <Stack direction="row" spacing={1.5} justifyContent="flex-end" sx={{ px: 3, py: 2, borderTop: 1, borderColor: 'divider', bgcolor: 'background.default' }}>
          <Button variant="outlined" onClick={() => setBulkConfirm(null)}>
            Cancel
          </Button>
          <Button
            variant="contained"
            color={bulkConfirm?.color || 'primary'}
            onClick={executeBulkAction}
            sx={{ textTransform: 'none', fontWeight: 600 }}
          >
            {bulkConfirm?.confirmLabel || 'Confirm'}
          </Button>
        </Stack>
      </Drawer>

      <Drawer
        anchor="right"
        open={Boolean(roleDialogUser)}
        onClose={() => !roleDialogSaving && setRoleDialogUser(null)}
        PaperProps={{ sx: { width: { xs: '100%', sm: 420 }, display: 'flex', flexDirection: 'column' } }}
      >
        <Box sx={{ px: 3, py: 2, borderBottom: 1, borderColor: 'divider', fontWeight: 700, fontSize: '1.1rem' }}>
          Change Role
        </Box>
        <Box sx={{ p: 3, flexGrow: 1, overflowY: 'auto' }}>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Update the assigned role for <strong>{roleDialogUser?.full_name || roleDialogUser?.email}</strong>.
          </Typography>
          <FormControl fullWidth size="small">
            <InputLabel id="single-role-dialog-label">Role</InputLabel>
            <Select
              labelId="single-role-dialog-label"
              label="Role"
              value={roleDialogValue}
              onChange={(e) => setRoleDialogValue(e.target.value)}
              disabled={roleDialogSaving}
            >
              {assignableRoles.map((r) => (
                <MenuItem key={r.id} value={r.id}>
                  {r.name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Box>
        <Stack direction="row" spacing={1.5} justifyContent="flex-end" sx={{ px: 3, py: 2, borderTop: 1, borderColor: 'divider', bgcolor: 'background.default' }}>
          <Button variant="outlined" onClick={() => setRoleDialogUser(null)} disabled={roleDialogSaving}>
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={handleSaveRoleDialog}
            disabled={!roleDialogValue || roleDialogSaving}
            sx={{ textTransform: 'none', fontWeight: 600 }}
          >
            {roleDialogSaving ? 'Saving...' : 'Save Role'}
          </Button>
        </Stack>
      </Drawer>

      <Drawer
        anchor="right"
        open={Boolean(resetPwUser)}
        onClose={() => !resetPwSaving && setResetPwUser(null)}
        PaperProps={{ sx: { width: { xs: '100%', sm: 420 }, display: 'flex', flexDirection: 'column' } }}
      >
        <Box sx={{ px: 3, py: 2, borderBottom: 1, borderColor: 'divider', fontWeight: 700, fontSize: '1.1rem' }}>
          Reset Password
        </Box>
        <Box sx={{ p: 3, flexGrow: 1, overflowY: 'auto' }}>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Set a new password for <strong>{resetPwUser?.full_name || resetPwUser?.email}</strong>.
          </Typography>
          <Stack spacing={2}>
            <TextField
              label="New Password"
              type="password"
              size="small"
              fullWidth
              value={resetPwValue}
              onChange={(e) => setResetPwValue(e.target.value)}
              disabled={resetPwSaving}
              helperText="Minimum 8 characters"
            />
            <TextField
              label="Confirm Password"
              type="password"
              size="small"
              fullWidth
              value={resetPwConfirm}
              onChange={(e) => setResetPwConfirm(e.target.value)}
              disabled={resetPwSaving}
            />
          </Stack>
        </Box>
        <Stack direction="row" spacing={1.5} justifyContent="flex-end" sx={{ px: 3, py: 2, borderTop: 1, borderColor: 'divider', bgcolor: 'background.default' }}>
          <Button variant="outlined" onClick={() => setResetPwUser(null)} disabled={resetPwSaving}>
            Cancel
          </Button>
          <Button
            variant="contained"
            color="warning"
            onClick={handleSaveResetPassword}
            disabled={!resetPwValue || !resetPwConfirm || resetPwSaving}
            sx={{ textTransform: 'none', fontWeight: 600 }}
          >
            {resetPwSaving ? 'Resetting...' : 'Reset Password'}
          </Button>
        </Stack>
      </Drawer>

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