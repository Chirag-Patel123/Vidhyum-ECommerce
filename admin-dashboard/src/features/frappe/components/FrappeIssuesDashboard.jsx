import {
  Alert,
  Box,
  Chip,
  CircularProgress,
  IconButton,
  List,
  ListItem,
  ListItemText,
  Tooltip,
  Typography,
} from "@mui/material";
import { IconRefresh } from "@tabler/icons-react";
import { useCallback, useEffect, useState } from "react";
import { getApiErrorMessage } from "@/shared/api/client";
import { getFrappeIssuesApi } from "@/features/frappe/api/frappe.api";
import DashboardCard from "@/shared/components/DashboardCard";

export default function FrappeIssuesDashboard({ refreshTrigger = 0, headerAction = null }) {
  const [issues, setIssues] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadIssues = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await getFrappeIssuesApi("Open");
      setIssues(data);
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to load Frappe issues."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadIssues();
  }, [loadIssues, refreshTrigger]);

  useEffect(() => {
    const onSync = (event) => {
      const cats = event?.detail?.categories || [];
      if (cats.includes("issue_sync")) {
        loadIssues();
      }
    };
    window.addEventListener("frappe:sync", onSync);
    return () => window.removeEventListener("frappe:sync", onSync);
  }, [loadIssues]);

  return (
    <DashboardCard
      title="Active Support Issues (Frappe)"
      subtitle="Open issues synced from your Frappe instance"
      action={
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          {headerAction}
          <Tooltip title="Refresh issues">
            <span>
              <IconButton onClick={loadIssues} disabled={loading} size="small">
                <IconRefresh size={18} />
              </IconButton>
            </span>
          </Tooltip>
        </Box>
      }
    >
      {error ? (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      ) : null}

      {loading ? (
        <Box sx={{ py: 4, display: "flex", justifyContent: "center" }}>
          <CircularProgress size={28} />
        </Box>
      ) : issues.length === 0 ? (
        <Typography color="text.secondary" variant="body2">
          No open issues.
        </Typography>
      ) : (
        <List disablePadding>
          {issues.map((issue, idx) => (
            <ListItem
              key={issue.name || idx}
              divider={idx < issues.length - 1}
              sx={{ px: 0 }}
            >
              <ListItemText
                primary={issue.subject || issue.name}
                secondary={`ID: ${issue.name} | Raised By: ${issue.raised_by || "N/A"}`}
              />
              <Chip
                label={issue.status || "Open"}
                color={issue.status === "Open" ? "warning" : "success"}
                size="small"
              />
            </ListItem>
          ))}
        </List>
      )}
    </DashboardCard>
  );
}
