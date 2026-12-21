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
  Tooltip,
  Typography,
} from "@mui/material";
import { IconPlus, IconRefresh } from "@tabler/icons-react";
import { useCallback, useEffect, useState } from "react";
import { getApiErrorMessage } from "@/shared/api/client";
import { getFrappeTodosApi } from "@/features/frappe/api/frappe.api";
import CreateTodoModal from "./CreateTodoModal";
import DashboardCard from "@/shared/components/DashboardCard";

const PRIORITY_COLOR_MAP = {
  High: "error",
  Medium: "warning",
  Low: "info",
};

function stripHtml(text) {
  if (!text) return "";
  return String(text).replace(/<[^>]*>/g, "").trim();
}

export default function FrappeTodosDashboard() {
  const [todos, setTodos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modalOpen, setModalOpen] = useState(false);

  const loadTodos = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await getFrappeTodosApi("Open");
      setTodos(data);
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to load Frappe ToDos."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTodos();
  }, [loadTodos]);

  useEffect(() => {
    const onSync = (event) => {
      const cats = event?.detail?.categories || [];
      if (cats.includes("issue_sync")) {
        loadTodos();
      }
    };
    window.addEventListener("frappe:sync", onSync);
    return () => window.removeEventListener("frappe:sync", onSync);
  }, [loadTodos]);

  return (
    <DashboardCard
      title="Open Tasks (Frappe ToDo)"
      subtitle="Pending ToDo items synced from your Frappe instance"
      action={
        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          <Button
            size="small"
            variant="contained"
            startIcon={<IconPlus size={16} />}
            onClick={() => setModalOpen(true)}
          >
            New Task
          </Button>
          <Tooltip title="Refresh tasks">
            <span>
              <IconButton onClick={loadTodos} disabled={loading} size="small">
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
      ) : todos.length === 0 ? (
        <Typography color="text.secondary" variant="body2">
          No open tasks.
        </Typography>
      ) : (
        <List disablePadding>
          {todos.map((todo, idx) => {
            const priority = todo.priority || "Medium";
            const summary = stripHtml(todo.description) || todo.name;
            return (
              <ListItem
                key={todo.name || idx}
                divider={idx < todos.length - 1}
                sx={{ px: 0 }}
              >
                <ListItemText
                  primary={summary}
                  secondary={`ID: ${todo.name}${todo.date ? ` | Due: ${todo.date}` : ""}`}
                />
                <Chip
                  label={priority}
                  color={PRIORITY_COLOR_MAP[priority] || "default"}
                  size="small"
                />
              </ListItem>
            );
          })}
        </List>
      )}
      <CreateTodoModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onCreated={() => loadTodos()}
      />
    </DashboardCard>
  );
}
