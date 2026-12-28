import {
  AppBar,
  Badge,
  Box,
  Button,
  Chip,
  Divider,
  IconButton,
  Menu,
  MenuItem,
  Stack,
  Toolbar,
  Tooltip,
  Typography,
} from "@mui/material";
import { styled } from "@mui/material/styles";
import {
  IconBellRinging,
  IconCalendarEvent,
  IconChecks,
  IconMenu2,
  IconRefresh,
  IconShieldCheck,
  IconUserPlus,
} from "@tabler/icons-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  getNotificationsApi,
  markAllNotificationsReadApi,
  markNotificationReadApi,
} from "@/features/notifications/api/notifications.api";
import { useAuth } from "@/features/auth/context/AuthContext";
import ProfileMenu from "./ProfileMenu";

const CATEGORY_META = {
  role_change: { label: "Role", color: "#5D87FF", bg: "#ECF2FF", Icon: IconShieldCheck },
  registration: { label: "New User", color: "#13DEB9", bg: "#E6FFFA", Icon: IconUserPlus },
  user_sync: { label: "Sync", color: "#5D87FF", bg: "#ECF2FF", Icon: IconRefresh },
  issue_sync: { label: "Issue", color: "#FA896B", bg: "#FDEDE8", Icon: IconBellRinging },
  calendar: { label: "Calendar", color: "#FFAE1F", bg: "#FEF5E5", Icon: IconCalendarEvent },
  system: { label: "Alert", color: "#539BFF", bg: "#EBF3FE", Icon: IconBellRinging },
};

function formatTimeAgo(dateStr) {
  if (!dateStr) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000));
  if (diffSec < 60) return "Just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(dateStr).toLocaleDateString([], { month: "short", day: "numeric" });
}

const AppBarStyled = styled(AppBar)(({ theme }) => ({
  boxShadow: "none",
  background: theme.palette.background.paper,
  justifyContent: "center",
  backdropFilter: "blur(4px)",
  minHeight: 70,
}));

const ToolbarStyled = styled(Toolbar)(({ theme }) => ({
  width: "100%",
  color: theme.palette.text.secondary,
  minHeight: 70,
}));

export default function Header({ toggleMobileSidebar }) {
  const { user, hasPermission } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const isInventoryPage = location.pathname.startsWith("/inventory");
  const dispatchInventoryAction = (action) =>
    window.dispatchEvent(new CustomEvent("inventory:action", { detail: action }));
  const [notifAnchor, setNotifAnchor] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loadingNotifs, setLoadingNotifs] = useState(false);
  const lastSeenTopIdRef = useRef(null);

  const fetchNotifications = useCallback(async () => {
    if (!user) return;
    try {
      setLoadingNotifs(true);
      const data = await getNotificationsApi();
      const items = data.results || [];
      setNotifications(items);
      setUnreadCount(data.unread_count ?? 0);

      const topId = items[0]?.id ?? null;
      if (topId !== null && lastSeenTopIdRef.current !== null && topId > lastSeenTopIdRef.current) {
        const newCategories = Array.from(
          new Set(items.filter((n) => n.id > lastSeenTopIdRef.current).map((n) => n.category))
        );
        if (newCategories.length > 0) {
          window.dispatchEvent(new CustomEvent("data:sync", { detail: { categories: newCategories } }));
        }
      }
      if (topId !== null) {
        lastSeenTopIdRef.current = topId;
      }
    } catch {
      // Keep existing list on transient network error
    } finally {
      setLoadingNotifs(false);
    }
  }, [user]);

  useEffect(() => {
    fetchNotifications();
    const timer = setInterval(fetchNotifications, 8000);
    return () => clearInterval(timer);
  }, [fetchNotifications]);

  const handleOpenMenu = (event) => {
    setNotifAnchor(event.currentTarget);
    fetchNotifications();
  };

  const handleNotificationClick = async (item) => {
    if (!item.is_read) {
      setNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n))
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
      try {
        const res = await markNotificationReadApi(item.id);
        if (typeof res?.unread_count === "number") {
          setUnreadCount(res.unread_count);
        }
      } catch {
        // Ignore
      }
    }
    setNotifAnchor(null);
    if (item.link) {
      navigate(item.link);
    }
  };

  const handleMarkAllRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    setUnreadCount(0);
    try {
      await markAllNotificationsReadApi();
    } catch {
      fetchNotifications();
    }
  };

  return (
    <AppBarStyled position="sticky" color="default">
      <ToolbarStyled>
        <IconButton
          color="inherit"
          aria-label="Open navigation menu"
          onClick={toggleMobileSidebar}
          sx={{
            display: { lg: "none", xs: "inline-flex" },
            mr: 1,
          }}
        >
          <IconMenu2 size={20} />
        </IconButton>

        <Box
          sx={{
            flexGrow: 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            px: 2,
          }}
        >
          {isInventoryPage && (
            <Stack
              direction="row"
              spacing={1.5}
              alignItems="center"
              sx={{ display: { xs: "none", md: "flex" } }}
            >
              {[
                { key: "inward", label: "Stock Inward" },
                { key: "outward", label: "Stock Outward" },
                { key: "transfer", label: "Stock Transfer" },
                { key: "adjustment", label: "Stock Adjustment" },
              ].map((btn) => (
                <Button
                  key={btn.key}
                  variant="contained"
                  size="small"
                  onClick={() => dispatchInventoryAction(btn.key)}
                  sx={{ whiteSpace: "nowrap", fontWeight: 600, px: 2 }}
                >
                  {btn.label}
                </Button>
              ))}
            </Stack>
          )}
        </Box>

        <Stack direction="row" spacing={1.25} alignItems="center">
          <Chip
            label={user?.role?.name || "Buyer"}
            size="small"
            sx={{
              display: { xs: "none", sm: "inline-flex" },
              bgcolor: "primary.light",
              color: "primary.main",
              fontWeight: 600,
            }}
          />
          <Tooltip title={unreadCount > 0 ? `${unreadCount} unread notification(s)` : "Notifications"}>
            <IconButton
              size="large"
              aria-label="Show notifications"
              color="inherit"
              onClick={handleOpenMenu}
            >
              <Badge badgeContent={unreadCount} max={99} color="error" invisible={unreadCount === 0}>
                <IconBellRinging size={21} stroke={1.5} />
              </Badge>
            </IconButton>
          </Tooltip>
          <ProfileMenu />
        </Stack>

        <Menu
          anchorEl={notifAnchor}
          open={Boolean(notifAnchor)}
          onClose={() => setNotifAnchor(null)}
          anchorOrigin={{ horizontal: "right", vertical: "bottom" }}
          transformOrigin={{ horizontal: "right", vertical: "top" }}
          PaperProps={{
            sx: {
              width: { xs: 310, sm: 370 },
              maxHeight: 460,
              mt: 1,
              p: 1,
              borderRadius: "7px",
              border: "1px solid #E5EAEF",
              boxShadow: "0 9px 17.5px rgba(0,0,0,0.08)",
            },
          }}
        >
          <Stack
            direction="row"
            alignItems="center"
            justifyContent="space-between"
            px={1.5}
            py={1}
          >
            <Stack direction="row" spacing={1} alignItems="center">
              <Typography variant="subtitle2" fontWeight={700}>
                Notifications
              </Typography>
              {unreadCount > 0 && (
                <Chip
                  label={`${unreadCount} new`}
                  size="small"
                  color="primary"
                  sx={{ height: 20, fontSize: "11px", fontWeight: 600 }}
                />
              )}
            </Stack>
            <Stack direction="row" spacing={0.5} alignItems="center">
              {unreadCount > 0 && (
                <Button
                  size="small"
                  startIcon={<IconChecks size={14} />}
                  onClick={handleMarkAllRead}
                  sx={{ fontSize: "11.5px", textTransform: "none", py: 0.25 }}
                >
                  Mark all read
                </Button>
              )}
              <IconButton
                size="small"
                aria-label="Refresh notifications"
                onClick={fetchNotifications}
                disabled={loadingNotifs}
              >
                <IconRefresh size={15} />
              </IconButton>
            </Stack>
          </Stack>

          <Divider sx={{ my: 0.5 }} />

          <Box sx={{ maxHeight: 310, overflowY: "auto" }}>
            {notifications.length === 0 ? (
              <Box px={2} py={3} textAlign="center">
                <Typography variant="body2" color="text.secondary">
                  You&apos;re all caught up. No notifications yet.
                </Typography>
              </Box>
            ) : (
              notifications.map((item) => {
                const meta = CATEGORY_META[item.category] || CATEGORY_META.system;
                const CatIcon = meta.Icon;
                return (
                  <MenuItem
                    key={item.id}
                    onClick={() => handleNotificationClick(item)}
                    sx={{
                      alignItems: "flex-start",
                      whiteSpace: "normal",
                      borderRadius: "7px",
                      mb: 0.5,
                      py: 1.1,
                      px: 1.25,
                      bgcolor: item.is_read ? "transparent" : "rgba(93, 135, 255, 0.06)",
                      "&:hover": {
                        bgcolor: item.is_read ? "action.hover" : "rgba(93, 135, 255, 0.11)",
                      },
                    }}
                  >
                    <Box
                      sx={{
                        width: 32,
                        height: 32,
                        borderRadius: "7px",
                        bgcolor: meta.bg,
                        color: meta.color,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                        mr: 1.25,
                        mt: 0.25,
                      }}
                    >
                      <CatIcon size={17} />
                    </Box>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                        <Typography variant="subtitle2" fontWeight={item.is_read ? 600 : 700} noWrap>
                          {item.title}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" sx={{ flexShrink: 0 }}>
                          {formatTimeAgo(item.created_at)}
                        </Typography>
                      </Stack>
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        sx={{ display: "block", mt: 0.25, lineHeight: 1.35 }}
                      >
                        {item.message}
                      </Typography>
                    </Box>
                    {!item.is_read && (
                      <Box
                        sx={{
                          width: 8,
                          height: 8,
                          borderRadius: "50%",
                          bgcolor: "primary.main",
                          flexShrink: 0,
                          ml: 1,
                          mt: 0.75,
                        }}
                      />
                    )}
                  </MenuItem>
                );
              })
            )}
          </Box>

          <Divider sx={{ my: 0.5 }} />
          <Stack direction="row" spacing={1} px={1} py={0.5} justifyContent="space-between">
            <Button
              size="small"
              onClick={() => {
                setNotifAnchor(null);
                navigate("/calendar");
              }}
              sx={{ fontSize: "12px", textTransform: "none" }}
            >
              Open Calendar
            </Button>
            {hasPermission("audit.view") && (
              <Button
                size="small"
                onClick={() => {
                  setNotifAnchor(null);
                  navigate("/audit-logs");
                }}
                sx={{ fontSize: "12px", textTransform: "none" }}
              >
                Audit Logs
              </Button>
            )}
          </Stack>
        </Menu>
      </ToolbarStyled>
    </AppBarStyled>
  );
}
