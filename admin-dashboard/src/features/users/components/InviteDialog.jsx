import { useEffect, useState } from 'react';
import { Alert, Box, Button, Drawer, MenuItem, Stack, TextField } from '@mui/material';
import apiClient from '@/shared/api/client';

export default function InviteDialog({ open, onClose }) {
  const [roles, setRoles] = useState([]);
  const [email, setEmail] = useState('');
  const [roleId, setRoleId] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setEmail(''); setRoleId(''); setResult(null); setError('');
    apiClient.get('/users/invite/').then((r) => setRoles(r.data.roles)).catch(() => setError('Could not load roles.'));
  }, [open]);

  const send = async () => {
    setBusy(true); setError('');
    try {
      const { data } = await apiClient.post('/users/invite/', { email, role_id: roleId });
      setResult(data);
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not create the invite. Check the email and role.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      PaperProps={{ sx: { width: { xs: '100%', sm: 420 }, display: 'flex', flexDirection: 'column' } }}
    >
      <Box sx={{ px: 3, py: 2, borderBottom: 1, borderColor: 'divider', fontWeight: 700, fontSize: '1.1rem' }}>
        Invite Staff
      </Box>
      <Box sx={{ p: 3, flexGrow: 1, overflowY: 'auto' }}>
        <Stack spacing={2}>
          {error && <Alert severity="error">{error}</Alert>}
          {result ? (
            <>
              <Alert severity={result.email_sent ? 'success' : 'warning'}>
                {result.email_sent ? 'Invite email sent.' : 'Email was not sent. Copy the link and share it yourself.'}
              </Alert>
              <TextField label="Invite link (48 hours, one use)" value={result.link} multiline InputProps={{ readOnly: true }} />
              <Button variant="outlined" onClick={() => navigator.clipboard.writeText(result.link)}>Copy link</Button>
            </>
          ) : (
            <>
              <TextField label="Email" type="email" size="small" value={email} onChange={(e) => setEmail(e.target.value)} />
              <TextField select label="Role" size="small" value={roleId} onChange={(e) => setRoleId(e.target.value)}>
                {roles.map((r) => <MenuItem key={r.id} value={r.id}>{r.name}</MenuItem>)}
              </TextField>
            </>
          )}
        </Stack>
      </Box>
      <Stack direction="row" spacing={1.5} justifyContent="flex-end" sx={{ px: 3, py: 2, borderTop: 1, borderColor: 'divider', bgcolor: 'background.default' }}>
        <Button variant="outlined" onClick={onClose}>Close</Button>
        {!result && <Button variant="contained" disabled={busy || !email || !roleId} onClick={send}>Send invite</Button>}
      </Stack>
    </Drawer>
  );
}
