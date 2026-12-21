import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Stack,
  TextField,
} from "@mui/material";
import { IconSend } from "@tabler/icons-react";
import { useState } from "react";
import { getApiErrorMessage } from "@/shared/api/client";
import { sendFrappeEmailApi } from "@/features/frappe/api/frappe.api";
import DashboardCard from "@/shared/components/DashboardCard";

export default function SendNotification() {
  const [form, setForm] = useState({ to: "", subject: "", message: "" });
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState({ type: "", text: "" });

  const handleChange = (field) => (event) => {
    setForm((prev) => ({ ...prev, [field]: event.target.value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setFeedback({ type: "", text: "" });
    try {
      const result = await sendFrappeEmailApi(form);
      setFeedback({
        type: "success",
        text: result.message || "Email queued successfully.",
      });
      setForm({ to: "", subject: "", message: "" });
    } catch (err) {
      setFeedback({
        type: "error",
        text: getApiErrorMessage(err, "Failed to send notification."),
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DashboardCard
      title="Send Notification (Frappe Email)"
      subtitle="Queue an outgoing email via your Frappe instance (Admin / Superadmin)"
    >
      <Box component="form" onSubmit={handleSubmit}>
        <Stack spacing={2}>
          {feedback.text ? (
            <Alert severity={feedback.type}>{feedback.text}</Alert>
          ) : null}

          <TextField
            fullWidth
            required
            type="email"
            size="small"
            label="Recipient Email"
            value={form.to}
            onChange={handleChange("to")}
          />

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
            required
            multiline
            rows={3}
            size="small"
            label="Message"
            value={form.message}
            onChange={handleChange("message")}
          />

          <Box>
            <Button
              type="submit"
              variant="contained"
              disabled={submitting}
              startIcon={
                submitting ? (
                  <CircularProgress size={16} color="inherit" />
                ) : (
                  <IconSend size={16} />
                )
              }
            >
              {submitting ? "Sending..." : "Send Notification"}
            </Button>
          </Box>
        </Stack>
      </Box>
    </DashboardCard>
  );
}
