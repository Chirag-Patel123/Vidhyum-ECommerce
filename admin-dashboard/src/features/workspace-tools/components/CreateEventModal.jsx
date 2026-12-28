import {
  Alert,
  Box,
  Button,
  Checkbox,
  CircularProgress,
  Drawer,
  FormControlLabel,
  MenuItem,
  Stack,
  TextField,
} from "@mui/material";
import { useEffect, useState } from "react";
import { getApiErrorMessage } from "@/shared/api/client";
import { createEventApi, updateEventApi } from "@/features/workspace-tools/api/workspaceTools.api";

const INITIAL_FORM = {
  subject: "",
  starts_on: "",
  ends_on: "",
  event_type: "Public",
  description: "",
  sync_with_google_calendar: true,
};

function toDatetimeLocal(value) {
  if (!value) return "";
  return String(value).replace(" ", "T").slice(0, 16);
}

function stripHtml(text) {
  if (!text) return "";
  return String(text)
    .replace(/<[^>]*>/g, "\n")
    .split(/\r?\n/)
    .filter((line) => !/^Created by:\s*/i.test(line.trim()))
    .join("\n")
    .trim();
}

export default function CreateEventModal({ open, onClose, onCreated, event = null }) {
  const isEdit = Boolean(event);
  const [form, setForm] = useState(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setError("");
    if (event) {
      setForm({
        subject: event.subject || "",
        starts_on: toDatetimeLocal(event.starts_on),
        ends_on: toDatetimeLocal(event.ends_on),
        event_type: event.event_type || "Public",
        description: stripHtml(event.description),
        sync_with_google_calendar: Boolean(event.sync_with_google_calendar),
      });
    } else {
      setForm(INITIAL_FORM);
    }
  }, [open, event]);

  const handleChange = (field) => (e) => {
    const value =
      e.target.type === "checkbox" ? e.target.checked : e.target.value;
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleClose = () => {
    if (submitting) return;
    setError("");
    setForm(INITIAL_FORM);
    onClose();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const payload = {
        subject: form.subject.trim(),
        starts_on: form.starts_on,
        ...(form.ends_on ? { ends_on: form.ends_on } : isEdit ? { ends_on: null } : {}),
        event_type: form.event_type,
        description: form.description.trim(),
        sync_with_google_calendar: form.sync_with_google_calendar,
      };
      const saved = isEdit
        ? await updateEventApi(event.name, payload)
        : await createEventApi(payload);
      setForm(INITIAL_FORM);
      onCreated?.(saved);
      onClose();
    } catch (err) {
      setError(
        getApiErrorMessage(
          err,
          isEdit ? "Failed to update event locally." : "Failed to create event locally."
        )
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={handleClose}
      PaperProps={{ component: "form", onSubmit: handleSubmit, sx: { width: { xs: "100%", sm: 480 }, display: "flex", flexDirection: "column" } }}
    >
      <Box sx={{ px: 3, py: 2, borderBottom: 1, borderColor: "divider", fontWeight: 700, fontSize: "1.1rem", flexShrink: 0 }}>
        {isEdit ? "Edit Calendar Event" : "Schedule Calendar Event"}
      </Box>
      <Box sx={{ p: 3, flexGrow: 1, overflowY: "auto" }}>
        <Stack spacing={2}>
            {error ? <Alert severity="error">{error}</Alert> : null}

            <TextField
              fullWidth
              required
              size="small"
              label="Event Subject"
              inputProps={{ maxLength: 200 }}
              value={form.subject}
              onChange={handleChange("subject")}
            />

            <TextField
              fullWidth
              required
              type="datetime-local"
              size="small"
              label="Starts On"
              InputLabelProps={{ shrink: true }}
              value={form.starts_on}
              onChange={handleChange("starts_on")}
            />

            <TextField
              fullWidth
              type="datetime-local"
              size="small"
              label="Ends On (optional)"
              InputLabelProps={{ shrink: true }}
              value={form.ends_on}
              onChange={handleChange("ends_on")}
            />

            <TextField
              fullWidth
              select
              size="small"
              label="Event Type"
              value={form.event_type}
              onChange={handleChange("event_type")}
            >
              <MenuItem value="Public">Public</MenuItem>
              <MenuItem value="Private">Private</MenuItem>
            </TextField>

            <TextField
              fullWidth
              multiline
              rows={3}
              size="small"
              label="Description"
              value={form.description}
              onChange={handleChange("description")}
            />

            <FormControlLabel
              control={
                <Checkbox
                  checked={form.sync_with_google_calendar}
                  onChange={handleChange("sync_with_google_calendar")}
                  color="primary"
                />
              }
              label="Sync with Google Calendar (when connected locally)"
            />
        </Stack>
      </Box>
      <Stack direction="row" spacing={1.5} justifyContent="flex-end" sx={{ px: 3, py: 2, borderTop: 1, borderColor: "divider", bgcolor: "background.default", flexShrink: 0 }}>
        <Button variant="outlined" onClick={handleClose} disabled={submitting}>
          Cancel
        </Button>
        <Button
          type="submit"
          variant="contained"
          disabled={submitting}
          startIcon={submitting ? <CircularProgress size={16} color="inherit" /> : null}
        >
          {submitting
            ? isEdit
              ? "Saving..."
              : "Scheduling..."
            : isEdit
              ? "Save Changes"
              : "Create Event"}
        </Button>
      </Stack>
    </Drawer>
  );
}
