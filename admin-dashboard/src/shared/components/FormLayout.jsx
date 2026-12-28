import { Alert, Box, Button, Drawer, IconButton, Paper, Stack, Typography } from "@mui/material";
import { IconX } from "@tabler/icons-react";

// Common add/edit slide-over drawer: fixed header and footer, scrolling body.
export function FormDialog({ open, title, subtitle, error, saving, submitLabel = "Save", onClose, onSubmit, children }) {
  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      PaperProps={{
        component: "form",
        onSubmit,
        sx: {
          width: { xs: "100%", sm: 620, md: 720 },
          display: "flex",
          flexDirection: "column",
        },
      }}
    >
      <Stack
        direction="row"
        justifyContent="space-between"
        alignItems="center"
        sx={{ px: 3, py: 2, borderBottom: 1, borderColor: "divider", flexShrink: 0, bgcolor: "background.paper" }}
      >
        <Box>
          <Typography variant="h5" fontWeight={700}>{title}</Typography>
          {subtitle && <Typography variant="body2" color="text.secondary">{subtitle}</Typography>}
        </Box>
        <IconButton onClick={onClose} aria-label="Close"><IconX size={20} /></IconButton>
      </Stack>
      <Box sx={{ bgcolor: "background.default", p: { xs: 1.5, sm: 3 }, flexGrow: 1, overflowY: "auto" }}>
        <Stack spacing={2}>{children}</Stack>
      </Box>
      {error && <Alert severity="error" sx={{ borderRadius: 0, flexShrink: 0 }}>{error}</Alert>}
      <Stack
        direction="row"
        spacing={1.5}
        justifyContent="flex-end"
        sx={{ px: 3, py: 2, borderTop: 1, borderColor: "divider", flexShrink: 0, bgcolor: "background.paper" }}
      >
        <Button variant="outlined" onClick={onClose} disabled={saving}>Cancel</Button>
        <Button type="submit" variant="contained" disabled={saving}>{saving ? "Saving..." : submitLabel}</Button>
      </Stack>
    </Drawer>
  );
}

export function FormSection({ title, children }) {
  return (
    <Paper variant="outlined" sx={{ borderRadius: 2, overflow: "hidden", flexShrink: 0 }}>
      <Typography variant="subtitle2" fontWeight={700} color="text.primary" sx={{ px: 2, py: 1.25, bgcolor: "background.default", borderBottom: 1, borderColor: "divider" }}>
        {title}
      </Typography>
      {children}
    </Paper>
  );
}

// One table row: label cell on the left, input on the right (stacked on mobile).
export function FormField({ label, htmlFor, required, children }) {
  return (
    <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "195px minmax(0, 1fr)" }, borderTop: 1, borderColor: "divider" }}>
      <Box sx={{ px: 2, py: 1.5, bgcolor: "background.default", borderRight: { sm: 1 }, borderColor: { sm: "divider" }, display: "flex", alignItems: "center" }}>
        <Typography component="label" htmlFor={htmlFor} variant="body2" fontWeight={600}>
          {label}
          {required && <Box component="span" color="error.main"> *</Box>}
        </Typography>
      </Box>
      <Box sx={{ px: 2, py: 1.25 }}>{children}</Box>
    </Box>
  );
}
