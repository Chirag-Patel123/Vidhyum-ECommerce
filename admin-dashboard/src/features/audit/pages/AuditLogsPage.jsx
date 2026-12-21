import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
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
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { IconDownload, IconRefresh, IconSearch } from '@tabler/icons-react';
import { exportToCsv } from '@/shared/utils/exportCsv';
import DashboardCard from '@/shared/components/DashboardCard';
import auditApi from '@/features/audit/api/audit.api';
import {
  formatDateTime,
  getAuditActionStyle,
  parseApiError,
  unwrapListResponse,
  useDebouncedValue,
} from '@/shared/rbac/rbacHelpers';

const LOG_CATEGORIES = [
  { value: '', label: 'All Logs' },
  { value: 'audit', label: 'Audit Logs' },
  { value: 'calendar', label: 'Calendar Events' },
  { value: 'role_change', label: 'Role Changes' },
  { value: 'other', label: 'Other Activity' },
];

const CATEGORY_ACTION_MAP = {
  '': [
    'LOGIN',
    'REGISTER',
    'PASSWORD_CHANGED',
    'USER_CREATED',
    'USER_UPDATED',
    'USER_STATUS_CHANGED',
    'USER_DELETED',
    'EVENT_CREATED',
    'EVENT_UPDATED',
    'EVENT_DELETED',
    'USER_ROLE_CHANGED',
    'ROLE_CREATED',
    'ROLE_UPDATED',
    'ROLE_DELETED',
    'EMAIL_SENT',
    'FILE_UPLOADED',
    'PROFILE_SYNCED',
  ],
  audit: [
    'LOGIN',
    'REGISTER',
    'PASSWORD_CHANGED',
    'USER_CREATED',
    'USER_UPDATED',
    'USER_STATUS_CHANGED',
    'USER_DELETED',
  ],
  calendar: ['EVENT_CREATED', 'EVENT_UPDATED', 'EVENT_DELETED'],
  role_change: ['USER_ROLE_CHANGED', 'ROLE_CREATED', 'ROLE_UPDATED', 'ROLE_DELETED'],
  other: ['EMAIL_SENT', 'FILE_UPLOADED', 'PROFILE_SYNCED'],
};

function humanizeKey(key) {
  return String(key || '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function humanizeValue(val) {
  if (val === null || val === undefined || val === '') return '';
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  if (Array.isArray(val)) return val.map(humanizeKey).join(', ');
  return String(val).replace(/_/g, ' ');
}

function formatDetails(details) {
  if (!details || (typeof details === 'object' && Object.keys(details).length === 0)) {
    return '—';
  }
  if (typeof details === 'string') return details;

  const parts = [];
  if (details.previous_role || details.new_role) {
    parts.push(`${details.previous_role || 'None'} → ${details.new_role || 'None'}`);
  }
  if (
    typeof details.previous_is_active === 'boolean' &&
    typeof details.new_is_active === 'boolean'
  ) {
    const prev = details.previous_is_active ? 'Active' : 'Inactive';
    const next = details.new_is_active ? 'Active' : 'Inactive';
    parts.push(`${prev} → ${next}`);
  }
  if (details.source === 'force_logout') {
    parts.push('Force Logout');
  } else if (details.source) {
    parts.push(`Source: ${humanizeValue(details.source)}`);
  }
  if (typeof details.revoked_sessions === 'number') {
    parts.push(`Revoked sessions: ${details.revoked_sessions}`);
  }
  if (details.starts_on) {
    parts.push(`Starts: ${details.starts_on}`);
  }
  if (details.ends_on) {
    parts.push(`Ends: ${details.ends_on}`);
  }

  const handledKeys = new Set([
    'previous_role',
    'new_role',
    'previous_is_active',
    'new_is_active',
    'source',
    'revoked_sessions',
    'starts_on',
    'ends_on',
  ]);
  for (const [k, v] of Object.entries(details)) {
    if (handledKeys.has(k)) continue;
    const text = humanizeValue(v);
    if (text) {
      parts.push(`${humanizeKey(k)}: ${text}`);
    }
  }
  return parts.length > 0 ? parts.join(' • ') : '—';
}

function getEventLogStatus(log) {
  if (log.action === 'EVENT_DELETED') {
    return { label: 'Deleted', bg: '#FDEDE8', color: '#FA896B' };
  }
  if (log.action !== 'EVENT_CREATED' && log.action !== 'EVENT_UPDATED') {
    return null;
  }
  const rawDt = log.details?.ends_on || log.details?.starts_on;
  if (!rawDt) {
    return null;
  }
  const parsed = new Date(String(rawDt).replace(' ', 'T'));
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  if (parsed >= new Date()) {
    return { label: 'Live', bg: '#E6FFFA', color: '#0F9D84' };
  }
  return { label: 'Completed', bg: '#F2F6FA', color: '#5A6A85' };
}

function getCategoryLabel(action) {
  for (const [cat, actions] of Object.entries(CATEGORY_ACTION_MAP)) {
    if (cat && actions.includes(action)) {
      return LOG_CATEGORIES.find((c) => c.value === cat)?.label || cat;
    }
  }
  return 'Other Activity';
}

function handleExportLogsCsv(category, rows) {
  if (category === 'calendar') {
    exportToCsv('calendar_event_logs.csv', rows, [
      { label: 'ID', key: 'id' },
      { label: 'Action', key: 'action' },
      { label: 'Event', value: (l) => l.target_label || l.target_id || '' },
      { label: 'Actor', value: (l) => l.actor?.email || 'System' },
      { label: 'Starts On', value: (l) => l.details?.starts_on || '' },
      { label: 'Ends On', value: (l) => l.details?.ends_on || '' },
      { label: 'Event Status', value: (l) => getEventLogStatus(l)?.label || '' },
      { label: 'Timestamp', value: (l) => formatDateTime(l.created_at) },
    ]);
    return;
  }
  if (category === 'role_change') {
    exportToCsv('role_change_logs.csv', rows, [
      { label: 'ID', key: 'id' },
      { label: 'Action', key: 'action' },
      { label: 'Changed By', value: (l) => l.actor?.email || 'System' },
      { label: 'Target User / Role', value: (l) => l.target_label || l.target_id || '' },
      { label: 'Previous Role', value: (l) => l.details?.previous_role || '' },
      { label: 'New Role', value: (l) => l.details?.new_role || '' },
      { label: 'Timestamp', value: (l) => formatDateTime(l.created_at) },
    ]);
    return;
  }
  if (category === 'audit') {
    exportToCsv('audit_logs.csv', rows, [
      { label: 'ID', key: 'id' },
      { label: 'Action', key: 'action' },
      { label: 'Actor', value: (l) => l.actor?.email || 'System' },
      { label: 'Target Type', key: 'target_type' },
      { label: 'Target', value: (l) => l.target_label || l.target_id || '' },
      { label: 'Source', value: (l) => l.details?.source || 'web' },
      { label: 'IP Address', key: 'ip_address' },
      { label: 'Timestamp', value: (l) => formatDateTime(l.created_at) },
    ]);
    return;
  }
  if (category === 'other') {
    exportToCsv('other_activity_logs.csv', rows, [
      { label: 'ID', key: 'id' },
      { label: 'Action', key: 'action' },
      { label: 'Actor', value: (l) => l.actor?.email || 'System' },
      { label: 'Target Type', key: 'target_type' },
      { label: 'Target', value: (l) => l.target_label || l.target_id || '' },
      { label: 'Details', value: (l) => formatDetails(l.details) },
      { label: 'Timestamp', value: (l) => formatDateTime(l.created_at) },
    ]);
    return;
  }
  exportToCsv('all_system_logs.csv', rows, [
    { label: 'ID', key: 'id' },
    { label: 'Category', value: (l) => getCategoryLabel(l.action) },
    { label: 'Action', key: 'action' },
    { label: 'Actor', value: (l) => l.actor?.email || 'System' },
    { label: 'Target Type', key: 'target_type' },
    { label: 'Target', value: (l) => l.target_label || l.target_id || '' },
    { label: 'Status', value: (l) => getEventLogStatus(l)?.label || '' },
    { label: 'IP Address', key: 'ip_address' },
    { label: 'Timestamp', value: (l) => formatDateTime(l.created_at) },
  ]);
}

const EXPORT_LABELS = {
  '': 'Export All Logs CSV',
  audit: 'Export Audit CSV',
  calendar: 'Export Calendar CSV',
  role_change: 'Export Role Changes CSV',
  other: 'Export Other CSV',
};

export default function AuditLogsPage() {
  const [logs, setLogs] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput, 350);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(20);

  const availableActions = CATEGORY_ACTION_MAP[categoryFilter] || CATEGORY_ACTION_MAP[''];

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await auditApi.list({
        page: page + 1,
        page_size: rowsPerPage,
        category: categoryFilter,
        action: actionFilter,
        search: debouncedSearch.trim(),
      });
      const { items, count } = unwrapListResponse(data);
      setLogs(items);
      setTotalCount(count);
    } catch (err) {
      setError(parseApiError(err, 'Failed to load audit logs.').message);
    } finally {
      setLoading(false);
    }
  }, [page, rowsPerPage, categoryFilter, actionFilter, debouncedSearch]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  return (
    <Box>
      <DashboardCard
        title="System Logs"
        subtitle="Categorized audit, calendar event, role change, and activity logs (Superadmin only)"
        action={
          <Stack direction="row" spacing={1.2} alignItems="center">
            <Button
              variant="outlined"
              size="small"
              startIcon={<IconDownload size={16} />}
              disabled={logs.length === 0}
              onClick={() => handleExportLogsCsv(categoryFilter, logs)}
            >
              {EXPORT_LABELS[categoryFilter] || 'Export CSV'}
            </Button>
            <Tooltip title="Refresh audit logs">
              <IconButton onClick={fetchLogs} size="small" sx={{ border: '1px solid #E5EAEF' }}>
                <IconRefresh size={18} />
              </IconButton>
            </Tooltip>
          </Stack>
        }
      >
        <Tabs
          value={categoryFilter}
          onChange={(_e, nextCategory) => {
            setCategoryFilter(nextCategory);
            setActionFilter('');
            setPage(0);
          }}
          variant="scrollable"
          scrollButtons="auto"
          sx={{ mb: 2.5, borderBottom: 1, borderColor: 'divider' }}
        >
          {LOG_CATEGORIES.map((cat) => (
            <Tab key={cat.value || 'all'} value={cat.value} label={cat.label} />
          ))}
        </Tabs>

        {error && (
          <Alert severity="error" sx={{ mb: 2.5, borderRadius: '7px' }}>
            {error}
          </Alert>
        )}

        <Stack
          direction={{ xs: 'column', md: 'row' }}
          spacing={2}
          sx={{ mb: 3 }}
          alignItems={{ md: 'center' }}
        >
          <TextField
            size="small"
            placeholder="Search actor, target, or IP..."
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

          <FormControl size="small" sx={{ minWidth: 220 }}>
            <InputLabel id="audit-action-label">Action Type</InputLabel>
            <Select
              labelId="audit-action-label"
              label="Action Type"
              value={actionFilter}
              onChange={(e) => {
                setActionFilter(e.target.value);
                setPage(0);
              }}
            >
              <MenuItem value="">All Actions</MenuItem>
              {availableActions.map((act) => (
                <MenuItem key={act} value={act}>
                  {act}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          {(searchInput || actionFilter) && (
            <Button
              variant="text"
              color="inherit"
              size="small"
              onClick={() => {
                setSearchInput('');
                setActionFilter('');
                setPage(0);
              }}
            >
              Clear
            </Button>
          )}
        </Stack>

        <TableContainer>
          <Table sx={{ minWidth: 760 }}>
            <TableHead>
              <TableRow sx={{ '& th': { fontWeight: 600, color: '#2A3547', borderColor: '#E5EAEF' } }}>
                <TableCell>Timestamp</TableCell>
                <TableCell>Actor</TableCell>
                <TableCell>Action</TableCell>
                <TableCell>Target</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>IP Address</TableCell>
                <TableCell>Details</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <TableRow key={idx}>
                    <TableCell colSpan={7}>
                      <Skeleton height={40} />
                    </TableCell>
                  </TableRow>
                ))
              ) : logs.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} align="center" sx={{ py: 5 }}>
                    <Typography variant="body1" color="text.secondary">
                      No audit events recorded yet.
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : (
                logs.map((log) => {
                  const actionStyle = getAuditActionStyle(log.action);
                  const eventStatus = getEventLogStatus(log);
                  const actorLabel =
                    log.actor?.email || log.actor_email || log.actor?.full_name || 'System';
                  const detailsText = formatDetails(log.details);

                  return (
                    <TableRow key={log.id} hover sx={{ '& td': { borderColor: '#E5EAEF' } }}>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>
                        <Typography variant="body2" color="#5A6A85">
                          {formatDateTime(log.created_at)}
                        </Typography>
                      </TableCell>

                      <TableCell>
                        <Typography variant="subtitle2" fontWeight={600} color="#2A3547">
                          {actorLabel}
                        </Typography>
                      </TableCell>

                      <TableCell>
                        <Chip
                          label={log.action}
                          size="small"
                          sx={{
                            fontWeight: 600,
                            fontSize: '0.72rem',
                            bgcolor: actionStyle.bg,
                            color: actionStyle.color,
                            borderRadius: '6px',
                          }}
                        />
                      </TableCell>

                      <TableCell>
                        <Typography variant="body2" color="#2A3547">
                          {log.target_type ? `${log.target_type}: ` : ''}
                          {log.target_label || log.target_id || '—'}
                        </Typography>
                      </TableCell>

                      <TableCell>
                        {eventStatus ? (
                          <Chip
                            label={eventStatus.label}
                            size="small"
                            sx={{
                              fontWeight: 600,
                              fontSize: '0.72rem',
                              bgcolor: eventStatus.bg,
                              color: eventStatus.color,
                              borderRadius: '6px',
                            }}
                          />
                        ) : (
                          <Typography variant="body2" color="#5A6A85">
                            —
                          </Typography>
                        )}
                      </TableCell>

                      <TableCell>
                        <Typography variant="caption" color="#5A6A85" sx={{ fontFamily: 'monospace' }}>
                          {log.ip_address || '—'}
                        </Typography>
                      </TableCell>

                      <TableCell sx={{ maxWidth: 240 }}>
                        <Tooltip title={detailsText}>
                          <Typography
                            variant="caption"
                            color="#5A6A85"
                            noWrap
                            display="block"
                            sx={{ maxWidth: 220 }}
                          >
                            {detailsText}
                          </Typography>
                        </Tooltip>
                      </TableCell>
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
          rowsPerPageOptions={[10, 20, 50]}
        />
      </DashboardCard>
    </Box>
  );
}
