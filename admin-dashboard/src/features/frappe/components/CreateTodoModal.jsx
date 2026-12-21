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
import { createFrappeTodoApi } from "@/features/frappe/api/frappe.api";

const INITIAL_FORM = {
  description: "",
  priority: "Medium",
  date: "",
};

export default function CreateTodoModal({ open, onClose, onCreated }) {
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
      const payload = {
        description: form.description,
        priority: form.priority,
        ...(form.date ? { date: form.date } : {}),
      };
      const todo = await createFrappeTodoApi(payload);
      setForm(INITIAL_FORM);
      onCreated?.(todo);
      onClose();
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to create task in Frappe."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onClose={handleClose} fullWidth maxWidth="sm">
      <DialogTitle>Create New Frappe Task</DialogTitle>
      <form onSubmit={handleSubmit}>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {error ? <Alert severity="error">{error}</Alert> : null}

            <TextField
              fullWidth
              required
              multiline
              rows={3}
              size="small"
              label="Task Description"
              value={form.description}
              onChange={handleChange("description")}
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
              type="date"
              size="small"
              label="Due Date"
              InputLabelProps={{ shrink: true }}
              value={form.date}
              onChange={handleChange("date")}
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
            {submitting ? "Creating..." : "Create Task"}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
