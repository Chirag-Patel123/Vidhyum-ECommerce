import {
  Alert,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Stack,
  TextField,
} from "@mui/material";
import { useState } from "react";
import { getApiErrorMessage } from "@/shared/api/client";
import { createFrappeIssueApi } from "@/features/frappe/api/frappe.api";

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
      const issue = await createFrappeIssueApi(form);
      setForm(INITIAL_FORM);
      onCreated?.(issue);
      onClose();
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to create issue in Frappe."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onClose={handleClose} fullWidth maxWidth="sm">
      <DialogTitle>Create New Frappe Issue</DialogTitle>
      <form onSubmit={handleSubmit}>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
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
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={handleClose} disabled={submitting}>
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
        </DialogActions>
      </form>
    </Dialog>
  );
}
