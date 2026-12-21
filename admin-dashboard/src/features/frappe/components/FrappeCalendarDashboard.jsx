import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  IconButton,
  List,
  ListItem,
  ListItemText,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
import {
  IconCalendarEvent,
  IconEdit,
  IconPlus,
  IconRefresh,
  IconTrash,
} from "@tabler/icons-react";
import { useCallback, useEffect, useState } from "react";
import { getApiErrorMessage } from "@/shared/api/client";
import { deleteFrappeEventApi, getFrappeEventsApi } from "@/features/frappe/api/frappe.api";
import { useAuth } from "@/features/auth/context/AuthContext";
import CreateEventModal from "./CreateEventModal";
import DashboardCard from "@/shared/components/DashboardCard";

function formatEventDate(value) {
  if (!value) return "TBD";
  const parsed = new Date(value.replace(" ", "T"));
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export default function FrappeCalendarDashboard() {
  const { user } = useAuth();
  const canManageEvents = Boolean(user?.role?.slug && user.role.slug !== "buyer");

  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState(null);
  const [deletingName, setDeletingName] = useState("");

  const loadEvents = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await getFrappeEventsApi();
      setEvents(data);
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to load Frappe calendar events."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  const handleOpenCreate = () => {
    setEditingEvent(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (ev) => {
    setEditingEvent(ev);
    setModalOpen(true);
  };

  const handleDelete = async (ev) => {
    if (!ev?.name || deletingName) return;
    setDeletingName(ev.name);
    setError("");
    try {
      await deleteFrappeEventApi(ev.name);
      await loadEvents();
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to delete calendar event."));
    } finally {
      setDeletingName("");
    }
  };

  return (
    <DashboardCard
      title="Calendar Events (Frappe / Google Calendar)"
      subtitle="Upcoming events synced with Frappe Event & Google Calendar"
      action={
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          {canManageEvents ? (
            <Button
              size="small"
              variant="contained"
              startIcon={<IconPlus size={16} />}
              onClick={handleOpenCreate}
            >
              New Event
            </Button>
          ) : null}
          <Tooltip title="Refresh events">
            <span>
              <IconButton onClick={loadEvents} disabled={loading} size="small">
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
      ) : events.length === 0 ? (
        <Typography color="text.secondary" variant="body2">
          No upcoming calendar events.
        </Typography>
      ) : (
        <List disablePadding>
          {events.map((ev, idx) => (
            <ListItem
              key={ev.name || idx}
              divider={idx < events.length - 1}
              sx={{ px: 0 }}
            >
              <ListItemText
                primary={
                  <Stack direction="row" spacing={1} alignItems="center">
                    <IconCalendarEvent size={16} color="#5D87FF" />
                    <span>{ev.subject || ev.name}</span>
                  </Stack>
                }
                secondary={`Starts: ${formatEventDate(ev.starts_on)}${
                  ev.ends_on ? ` | Ends: ${formatEventDate(ev.ends_on)}` : ""
                }${ev.created_by ? ` | Created by: ${ev.created_by}` : ""}`}
              />
              <Stack direction="row" spacing={0.75} alignItems="center">
                {ev.sync_with_google_calendar ? (
                  <Chip label="Google Sync" color="info" size="small" variant="outlined" />
                ) : null}
                <Chip
                  label={ev.event_type || "Public"}
                  color={ev.event_type === "Private" ? "default" : "primary"}
                  size="small"
                />
                {canManageEvents ? (
                  <>
                    <Tooltip title="Edit event">
                      <IconButton
                        size="small"
                        onClick={() => handleOpenEdit(ev)}
                        disabled={Boolean(deletingName)}
                        sx={{ color: "#5D87FF" }}
                      >
                        <IconEdit size={17} />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Delete event">
                      <span>
                        <IconButton
                          size="small"
                          onClick={() => handleDelete(ev)}
                          disabled={deletingName === ev.name}
                          sx={{ color: "#FA896B" }}
                        >
                          {deletingName === ev.name ? (
                            <CircularProgress size={15} color="inherit" />
                          ) : (
                            <IconTrash size={17} />
                          )}
                        </IconButton>
                      </span>
                    </Tooltip>
                  </>
                ) : null}
              </Stack>
            </ListItem>
          ))}
        </List>
      )}

      <CreateEventModal
        open={modalOpen}
        event={editingEvent}
        onClose={() => {
          setModalOpen(false);
          setEditingEvent(null);
        }}
        onCreated={() => loadEvents()}
      />
    </DashboardCard>
  );
}
