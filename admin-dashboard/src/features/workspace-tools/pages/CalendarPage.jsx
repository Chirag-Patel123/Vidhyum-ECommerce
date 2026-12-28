import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";
import {
  IconCalendarEvent,
  IconChevronLeft,
  IconChevronRight,
  IconEdit,
  IconPlus,
  IconRefresh,
  IconTrash,
} from "@tabler/icons-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { getApiErrorMessage } from "@/shared/api/client";
import {
  deleteEventApi,
  getEventsApi,
  syncGoogleCalendarApi,
} from "@/features/workspace-tools/api/workspaceTools.api";
import CreateEventModal from "@/features/workspace-tools/components/CreateEventModal";
import DashboardCard from "@/shared/components/DashboardCard";
import { useAuth } from "@/features/auth/context/AuthContext";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function parseDate(value) {
  if (!value) return null;
  const parsed = new Date(String(value).replace(" ", "T"));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function toDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatTime(value) {
  const parsed = parseDate(value);
  if (!parsed) return "";
  return parsed.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatFullDateTime(value) {
  const parsed = parseDate(value);
  if (!parsed) return "N/A";
  return parsed.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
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

export default function CalendarPage() {
  const { user } = useAuth();
  const canManageEvents = Boolean(user?.role?.slug && user.role.slug !== "buyer");
  const canSyncGoogle = ["admin", "superadmin"].includes(user?.role?.slug);

  const [viewMode, setViewMode] = useState("month");
  const [anchorDate, setAnchorDate] = useState(() => new Date());
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [syncingGoogle, setSyncingGoogle] = useState(false);
  const [error, setError] = useState("");
  const [syncNotice, setSyncNotice] = useState("");
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await getEventsApi();
      setEvents(data);
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to load calendar events."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  useEffect(() => {
    const onSync = (event) => {
      const cats = event?.detail?.categories || [];
      if (cats.includes("calendar")) {
        loadEvents();
      }
    };
    window.addEventListener("data:sync", onSync);
    return () => window.removeEventListener("data:sync", onSync);
  }, [loadEvents]);

  const monthDays = useMemo(() => {
    const year = anchorDate.getFullYear();
    const month = anchorDate.getMonth();
    const firstDayOfMonth = new Date(year, month, 1);
    const startOffset = firstDayOfMonth.getDay();
    const startDate = new Date(year, month, 1 - startOffset);

    const days = [];
    for (let i = 0; i < 42; i += 1) {
      const d = new Date(startDate);
      d.setDate(startDate.getDate() + i);
      days.push(d);
    }
    return days;
  }, [anchorDate]);

  const weekDays = useMemo(() => {
    const start = new Date(anchorDate);
    start.setDate(anchorDate.getDate() - anchorDate.getDay());
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  }, [anchorDate]);

  const eventsByDay = useMemo(() => {
    const map = {};
    for (const ev of events) {
      const start = parseDate(ev.starts_on);
      if (!start) continue;
      const end = parseDate(ev.ends_on) || start;
      const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
      const endDay = new Date(end.getFullYear(), end.getMonth(), end.getDate());

      let guard = 0;
      while (cursor <= endDay && guard < 60) {
        const key = toDateKey(cursor);
        if (!map[key]) map[key] = [];
        map[key].push(ev);
        cursor.setDate(cursor.getDate() + 1);
        guard += 1;
      }
    }
    return map;
  }, [events]);

  const todayKey = toDateKey(new Date());
  const anchorKey = toDateKey(anchorDate);

  const periodLabel = useMemo(() => {
    if (viewMode === "day") {
      return anchorDate.toLocaleDateString(undefined, {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric",
      });
    }
    if (viewMode === "week") {
      const first = weekDays[0];
      const last = weekDays[6];
      return `${first.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
      })} – ${last.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      })}`;
    }
    return anchorDate.toLocaleString(undefined, {
      month: "long",
      year: "numeric",
    });
  }, [anchorDate, viewMode, weekDays]);

  const stepPeriod = (direction) => {
    setAnchorDate((prev) => {
      const next = new Date(prev);
      if (viewMode === "month") {
        return new Date(prev.getFullYear(), prev.getMonth() + direction, 1);
      }
      if (viewMode === "week") {
        next.setDate(prev.getDate() + direction * 7);
        return next;
      }
      next.setDate(prev.getDate() + direction);
      return next;
    });
  };

  const handleToday = () => {
    setAnchorDate(new Date());
  };

  const handleOpenCreate = () => {
    setEditingEvent(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (ev) => {
    setSelectedEvent(null);
    setEditingEvent(ev);
    setModalOpen(true);
  };

  const handleDeleteSelected = async () => {
    if (!selectedEvent?.name || deleting) return;
    setDeleting(true);
    setError("");
    try {
      await deleteEventApi(selectedEvent.name);
      setSelectedEvent(null);
      await loadEvents();
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to delete calendar event."));
    } finally {
      setDeleting(false);
    }
  };

  const handleSyncGoogle = async () => {
    if (syncingGoogle) return;
    setSyncingGoogle(true);
    setError("");
    setSyncNotice("");
    try {
      const res = await syncGoogleCalendarApi();
      const summary = Array.isArray(res?.messages) && res.messages.length
        ? res.messages.join(" | ")
        : "Google Calendar synced successfully.";
      setSyncNotice(summary);
      await loadEvents();
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to sync with Google Calendar."));
    } finally {
      setSyncingGoogle(false);
    }
  };

  const renderEventChip = (ev, idx) => (
    <Chip
      key={`${ev.name}-${idx}`}
      size="small"
      clickable
      onClick={() => setSelectedEvent(ev)}
      label={`${ev.is_completed ? "✓ " : ""}${formatTime(ev.starts_on)} ${ev.subject || ev.name}`}
      sx={{
        justifyContent: "flex-start",
        height: 22,
        fontSize: "0.72rem",
        fontWeight: 600,
        opacity: ev.is_completed ? 0.65 : 1,
        bgcolor: ev.is_completed
          ? "#F2F6FA"
          : ev.event_type === "Private"
            ? "#FEF5E5"
            : "#ECF2FF",
        color: ev.is_completed
          ? "#5A6A85"
          : ev.event_type === "Private"
            ? "#C78200"
            : "#5D87FF",
        "& .MuiChip-label": {
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        },
      }}
    />
  );

  const dayViewEvents = eventsByDay[anchorKey] || [];

  return (
    <Box>
      <DashboardCard
        title={canManageEvents ? "Calendar" : "Calendar (Read-Only)"}
        subtitle={
          canManageEvents
            ? "View and manage Calendar events"
            : "View scheduled Calendar events"
        }
        action={
          <Stack direction="row" spacing={1} alignItems="center">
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

            {canSyncGoogle ? (
              <Button
                size="small"
                variant="outlined"
                onClick={handleSyncGoogle}
                disabled={syncingGoogle}
                startIcon={
                  syncingGoogle ? <CircularProgress size={14} /> : <IconRefresh size={16} />
                }
              >
                {syncingGoogle ? "Syncing..." : "Sync with Google"}
              </Button>
            ) : null}

            <Button
              variant="outlined"
              size="small"
              startIcon={<IconRefresh size={16} />}
              onClick={loadEvents}
              disabled={loading}
            >
              Refresh
            </Button>
          </Stack>
        }
      >
        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={1.5}
          justifyContent="space-between"
          alignItems={{ xs: "flex-start", sm: "center" }}
          sx={{ mb: 2 }}
        >
          <ToggleButtonGroup
            size="small"
            exclusive
            value={viewMode}
            onChange={(_e, next) => {
              if (next) setViewMode(next);
            }}
          >
            <ToggleButton value="month">Month</ToggleButton>
            <ToggleButton value="week">Week</ToggleButton>
            <ToggleButton value="day">Day</ToggleButton>
          </ToggleButtonGroup>

          <Stack direction="row" spacing={1} alignItems="center">
            <Button size="small" variant="outlined" onClick={handleToday}>
              Today
            </Button>
            <IconButton size="small" onClick={() => stepPeriod(-1)} aria-label="Previous period">
              <IconChevronLeft size={18} />
            </IconButton>
            <Typography variant="subtitle2" fontWeight={700} sx={{ minWidth: 150, textAlign: "center" }}>
              {periodLabel}
            </Typography>
            <IconButton size="small" onClick={() => stepPeriod(1)} aria-label="Next period">
              <IconChevronRight size={18} />
            </IconButton>
          </Stack>
        </Stack>

        {error ? (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        ) : null}

        {syncNotice ? (
          <Alert severity="success" sx={{ mb: 2 }} onClose={() => setSyncNotice("")}>
            {syncNotice}
          </Alert>
        ) : null}

        {loading && events.length === 0 ? (
          <Box sx={{ py: 8, display: "flex", justifyContent: "center" }}>
            <CircularProgress />
          </Box>
        ) : viewMode === "day" ? (
          dayViewEvents.length === 0 ? (
            <Typography color="text.secondary" variant="body2" sx={{ py: 4, textAlign: "center" }}>
              No events scheduled for {periodLabel}.
            </Typography>
          ) : (
            <List disablePadding>
              {dayViewEvents.map((ev, idx) => (
                <ListItem
                  key={`${ev.name}-${idx}`}
                  disablePadding
                  divider={idx < dayViewEvents.length - 1}
                >
                  <ListItemButton
                    onClick={() => setSelectedEvent(ev)}
                    sx={{ opacity: ev.is_completed ? 0.65 : 1, px: 1 }}
                  >
                    <ListItemText
                      primary={
                        <Stack direction="row" spacing={1} alignItems="center">
                          <IconCalendarEvent size={16} color="#5D87FF" />
                          <span>
                            {ev.is_completed ? "✓ " : ""}
                            {ev.subject || ev.name}
                          </span>
                        </Stack>
                      }
                      secondary={`${formatTime(ev.starts_on)}${
                        ev.ends_on ? ` – ${formatTime(ev.ends_on)}` : ""
                      }${ev.created_by ? ` | Created by: ${ev.created_by}` : ""}`}
                    />
                    <Stack direction="row" spacing={1} alignItems="center">
                      {ev.is_completed ? (
                        <Chip
                          label="Completed"
                          size="small"
                          sx={{ bgcolor: "#F2F6FA", color: "#5A6A85", fontWeight: 600 }}
                        />
                      ) : null}
                      {ev.sync_with_google_calendar ? (
                        <Chip label="Google Sync" color="info" size="small" variant="outlined" />
                      ) : null}
                      <Chip
                        label={ev.event_type || "Public"}
                        color={ev.event_type === "Private" ? "default" : "primary"}
                        size="small"
                      />
                    </Stack>
                  </ListItemButton>
                </ListItem>
              ))}
            </List>
          )
        ) : (
          <Box sx={{ overflowX: "auto" }}>
            <Box
              sx={{
                minWidth: 700,
                display: "grid",
                gridTemplateColumns: "repeat(7, minmax(0, 1fr))",
                borderTop: "1px solid #E5EAEF",
                borderLeft: "1px solid #E5EAEF",
              }}
            >
              {WEEKDAYS.map((day, idx) => (
                <Box
                  key={day}
                  sx={{
                    p: 1,
                    bgcolor: "background.default",
                    borderRight: "1px solid #E5EAEF",
                    borderBottom: "1px solid #E5EAEF",
                    textAlign: "center",
                  }}
                >
                  <Typography variant="subtitle2" fontWeight={700} color="text.secondary">
                    {viewMode === "week"
                      ? `${day} ${weekDays[idx].getDate()}`
                      : day}
                  </Typography>
                </Box>
              ))}

              {(viewMode === "week" ? weekDays : monthDays).map((dayDate) => {
                const key = toDateKey(dayDate);
                const isCurrentMonth = dayDate.getMonth() === anchorDate.getMonth();
                const isToday = key === todayKey;
                const dayEvents = eventsByDay[key] || [];
                const visibleEvents = viewMode === "week" ? dayEvents : dayEvents.slice(0, 3);

                return (
                  <Box
                    key={key}
                    sx={{
                      minHeight: viewMode === "week" ? 240 : 112,
                      p: 1,
                      borderRight: "1px solid #E5EAEF",
                      borderBottom: "1px solid #E5EAEF",
                      bgcolor:
                        viewMode === "week" || isCurrentMonth ? "#ffffff" : "#FAFBFC",
                      opacity: viewMode === "week" || isCurrentMonth ? 1 : 0.6,
                    }}
                  >
                    <Box sx={{ display: "flex", justifyContent: "flex-end", mb: 0.75 }}>
                      <Box
                        sx={{
                          width: 26,
                          height: 26,
                          borderRadius: "50%",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          bgcolor: isToday ? "primary.main" : "transparent",
                          color: isToday ? "#ffffff" : "text.primary",
                          fontWeight: isToday ? 700 : 500,
                          fontSize: "0.8rem",
                        }}
                      >
                        {dayDate.getDate()}
                      </Box>
                    </Box>

                    <Stack spacing={0.5}>
                      {visibleEvents.map((ev, idx) => renderEventChip(ev, idx))}
                      {viewMode === "month" && dayEvents.length > 3 ? (
                        <Typography variant="caption" color="text.secondary" sx={{ pl: 0.5 }}>
                          +{dayEvents.length - 3} more
                        </Typography>
                      ) : null}
                    </Stack>
                  </Box>
                );
              })}
            </Box>
          </Box>
        )}
      </DashboardCard>

      <Drawer
        anchor="right"
        open={Boolean(selectedEvent)}
        onClose={() => setSelectedEvent(null)}
        PaperProps={{ sx: { width: { xs: "100%", sm: 460 }, display: "flex", flexDirection: "column" } }}
      >
        <Box sx={{ px: 3, py: 2, borderBottom: 1, borderColor: "divider", fontWeight: 700, fontSize: "1.1rem", flexShrink: 0 }}>
          <Stack direction="row" spacing={1} alignItems="center">
            <IconCalendarEvent size={20} color="#5D87FF" />
            <span>{selectedEvent?.subject || selectedEvent?.name}</span>
          </Stack>
        </Box>
        <Box sx={{ p: 3, flexGrow: 1, overflowY: "auto" }}>
          {selectedEvent ? (
            <Stack spacing={1.5} sx={{ mt: 0.5 }}>
              <Stack direction="row" spacing={1}>
                <Chip
                  label={selectedEvent.event_type || "Public"}
                  color={selectedEvent.event_type === "Private" ? "default" : "primary"}
                  size="small"
                />
                {selectedEvent.is_completed ? (
                  <Chip
                    label="Completed"
                    size="small"
                    sx={{ bgcolor: "#F2F6FA", color: "#5A6A85", fontWeight: 600 }}
                  />
                ) : null}
                {selectedEvent.sync_with_google_calendar ? (
                  <Chip label="Google Sync" color="info" size="small" variant="outlined" />
                ) : null}
              </Stack>
              <Divider />
              <Typography variant="body2">
                <strong>Starts:</strong> {formatFullDateTime(selectedEvent.starts_on)}
              </Typography>
              {selectedEvent.ends_on ? (
                <Typography variant="body2">
                  <strong>Ends:</strong> {formatFullDateTime(selectedEvent.ends_on)}
                </Typography>
              ) : null}
              {selectedEvent.created_by ? (
                <Typography variant="body2">
                  <strong>Created by:</strong> {selectedEvent.created_by}
                </Typography>
              ) : null}
              {stripHtml(selectedEvent.description) ? (
                <Box>
                  <Typography variant="body2" fontWeight={600} mb={0.5}>
                    Description
                  </Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: "pre-line" }}>
                    {stripHtml(selectedEvent.description)}
                  </Typography>
                </Box>
              ) : null}
            </Stack>
          ) : null}
        </Box>
        <Stack direction="row" spacing={1.5} justifyContent="flex-end" sx={{ px: 3, py: 2, borderTop: 1, borderColor: "divider", bgcolor: "background.default", flexShrink: 0 }}>
          {canManageEvents && selectedEvent?.can_manage ? (
            <>
              <Button
                color="error"
                startIcon={
                  deleting ? <CircularProgress size={15} color="inherit" /> : <IconTrash size={16} />
                }
                onClick={handleDeleteSelected}
                disabled={deleting}
              >
                {deleting ? "Deleting..." : "Delete"}
              </Button>
              <Button
                variant="outlined"
                startIcon={<IconEdit size={16} />}
                onClick={() => handleOpenEdit(selectedEvent)}
                disabled={deleting}
              >
                Edit
              </Button>
            </>
          ) : null}
          <Button onClick={() => setSelectedEvent(null)} variant="contained" disabled={deleting}>
            Close
          </Button>
        </Stack>
      </Drawer>

      <CreateEventModal
        open={modalOpen}
        event={editingEvent}
        onClose={() => {
          setModalOpen(false);
          setEditingEvent(null);
        }}
        onCreated={() => loadEvents()}
      />
    </Box>
  );
}
