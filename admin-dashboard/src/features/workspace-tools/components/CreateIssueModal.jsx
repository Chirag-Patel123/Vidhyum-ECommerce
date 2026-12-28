import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Drawer,
  MenuItem,
  Stack,
  TextField,
} from "@mui/material";
import { useState } from "react";
import { getApiErrorMessage } from "@/shared/api/client";
import { createIssueApi } from "@/features/workspace-tools/api/workspaceTools.api";

const INITIAL_FORM = {
  subject: "",
  description: "",
  priority: "Medium",
};

export default function CreateIssueModal({ open, onClose, onCreated }) {
  const [form, setForm] = useState(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleChange = (field) => (event) => {
    setForm((prev) => ({ ...prev, [field]: event.target.value }));
  };

  const handleClose = () => {
    if (submitting) return;
    setError("");
    setForm(INITIAL_FORM);
    onClose();
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const issue = await createIssueApi(form);
      setForm(INITIAL_FORM);
      onCreated?.(issue);
      onClose();
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to create issue locally."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={handleClose}
      PaperProps={{ component: "form", onSubmit: handleSubmit, sx: { width: { xs: "100%", sm: 460 }, display: "flex", flexDirection: "column" } }}
    >
      <Box sx={{ px: 3, py: 2, borderBottom: 1, borderColor: "divider", fontWeight: 700, fontSize: "1.1rem" }}>
        Create New Issue
      </Box>
      <Box sx={{ p: 3, flexGrow: 1, overflowY: "auto" }}>
        <Stack spacing={2}>
          {error ? <Alert severity="error">{error}</Alert> : null}

          <TextField
            fullWidth
            required
            size="small"
            label="Subject"
            inputProps={{ maxLength: 200 }}
            value={form.subject}
            onChange={handleChange("subject")}
          />

          <TextField
            fullWidth
            select
            size="small"
            label="Priority"
            value={form.priority}
            onChange={handleChange("priority")}
          >
            <MenuItem value="Low">Low</MenuItem>
            <MenuItem value="Medium">Medium</MenuItem>
            <MenuItem value="High">High</MenuItem>
          </TextField>

          <TextField
            fullWidth
            multiline
            rows={4}
            size="small"
            label="Description"
            value={form.description}
            onChange={handleChange("description")}
          />
        </Stack>
      </Box>
      <Stack direction="row" spacing={1.5} justifyContent="flex-end" sx={{ px: 3, py: 2, borderTop: 1, borderColor: "divider", bgcolor: "background.default" }}>
        <Button variant="outlined" onClick={handleClose} disabled={submitting}>
          Cancel
        </Button>
        <Button
          type="submit"
          variant="contained"
          disabled={submitting}
          startIcon={submitting ? <CircularProgress size={16} color="inherit" /> : null}
        >
          {submitting ? "Creating..." : "Create Issue"}
        </Button>
      </Stack>
    </Drawer>
  );
}
