import { useEffect, useState } from 'react';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField } from '@mui/material';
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
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>Invite staff</DialogTitle>
      <DialogContent>
        <Stack spacing={2} mt={1}>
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
              <TextField label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              <TextField select label="Role" value={roleId} onChange={(e) => setRoleId(e.target.value)}>
                {roles.map((r) => <MenuItem key={r.id} value={r.id}>{r.name}</MenuItem>)}
              </TextField>
            </>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
        {!result && <Button variant="contained" disabled={busy || !email || !roleId} onClick={send}>Send invite</Button>}
      </DialogActions>
    </Dialog>
  );
}