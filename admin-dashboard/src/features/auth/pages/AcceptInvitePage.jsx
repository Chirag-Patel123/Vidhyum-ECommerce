import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Alert, Box, Button, Card, CardContent, Stack, TextField, Typography } from '@mui/material';
import apiClient from '@/shared/api/client';

export default function AcceptInvitePage() {
  const [params] = useSearchParams();
  const token = params.get('token');
  const [invite, setInvite] = useState(null);
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    apiClient.get('/auth/invite/', { params: { token } })
      .then((r) => setInvite(r.data))
      .catch((e) => setError(e.response?.data?.detail || 'Could not open this invite.'));
  }, [token]);

  const submit = async (e) => {
    e.preventDefault();
    if (password !== confirm) return setError('Passwords do not match.');
    setBusy(true); setError('');
    try {
      await apiClient.post('/auth/invite/', { token, full_name: name, password });
      setDone(true);
    } catch (err) {
      setError(err.response?.data?.detail || 'Could not create the account.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box minHeight="100vh" display="flex" alignItems="center" justifyContent="center" p={2}>
      <Card sx={{ width: '100%', maxWidth: 420 }}>
        <CardContent>
          <Stack spacing={2} component="form" onSubmit={submit}>
            <Typography variant="h4">Create your staff account</Typography>
            {error && <Alert severity="error">{error}</Alert>}
            {done && <Alert severity="success">Account created.</Alert>}
            {invite && !done && (
              <>
                <Typography>{invite.email} ({invite.role})</Typography>
                <TextField label="Full name" required value={name} onChange={(e) => setName(e.target.value)} />
                <TextField label="Password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
                <TextField label="Confirm password" type="password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
                <Button type="submit" variant="contained" disabled={busy}>Create account</Button>
              </>
            )}
            <Button component={Link} to="/auth/login">Go to sign in</Button>
          </Stack>
        </CardContent>
      </Card>
    </Box>
  );
}