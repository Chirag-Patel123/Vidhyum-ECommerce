import { Alert, Box, Button, Dialog, DialogActions, DialogContent, IconButton, Paper, Stack, Typography } from "@mui/material";
import { IconX } from "@tabler/icons-react";

// Common add/edit dialog: fixed header and footer, scrolling body.
export function FormDialog({ open, title, subtitle, error, saving, submitLabel = "Save", onClose, onSubmit, children }) {
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="md" PaperProps={{ component: "form", onSubmit }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ px: 3, py: 2, borderBottom: 1, borderColor: "divider" }}>
        <Box>
          <Typography variant="h5" fontWeight={700}>{title}</Typography>
          {subtitle && <Typography variant="body2" color="text.secondary">{subtitle}</Typography>}
        </Box>
        <IconButton onClick={onClose} aria-label="Close"><IconX size={20} /></IconButton>
      </Stack>
      <DialogContent sx={{ bgcolor: "grey.100", p: { xs: 1.5, sm: 3 } }}>
        <Stack spacing={2}>{children}</Stack>
      </DialogContent>
      {error && <Alert severity="error" sx={{ borderRadius: 0 }}>{error}</Alert>}
      <DialogActions sx={{ px: 3, py: 2, borderTop: 1, borderColor: "divider" }}>
        <Button variant="outlined" onClick={onClose} disabled={saving}>Cancel</Button>
        <Button type="submit" variant="contained" disabled={saving}>{saving ? "Saving..." : submitLabel}</Button>
      </DialogActions>
    </Dialog>
  );
}

export function FormSection({ title, children }) {
  return (
    <Paper variant="outlined" sx={{ borderRadius: 2, overflow: "hidden", flexShrink: 0 }}>
      <Typography variant="subtitle1" fontWeight={700} color="primary.dark" sx={{ px: 2, py: 1.25, bgcolor: "primary.light" }}>
        {title}
      </Typography>
      {children}
    </Paper>
  );
}

// One table row: label cell on the left, input on the right (stacked on mobile).
export function FormField({ label, htmlFor, required, children }) {
  return (
    <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "210px minmax(0, 1fr)" }, borderTop: 1, borderColor: "divider" }}>
      <Box sx={{ px: 2, py: 1.5, bgcolor: "grey.50", borderRight: { sm: 1 }, borderColor: { sm: "divider" }, display: "flex", alignItems: "center" }}>
        <Typography component="label" htmlFor={htmlFor} variant="body2" fontWeight={600}>
          {label}
          {required && <Box component="span" color="error.main"> *</Box>}
        </Typography>
      </Box>
      <Box sx={{ px: 2, py: 1.25 }}>{children}</Box>
    </Box>
  );
}