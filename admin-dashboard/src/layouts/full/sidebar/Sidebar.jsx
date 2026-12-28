import {
  Avatar,
  Box,
  Button,
  Chip,
  Divider,
  Drawer,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Stack,
  Tooltip,
  Typography,
  useMediaQuery,
} from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { IconExternalLink } from "@tabler/icons-react";
import { useMemo, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import ModernizeLogo from "@/shared/components/ModernizeLogo";
import { useAuth } from "@/features/auth/context/AuthContext";
import Menuitems from "./SidebarItems";

const SIDEBAR_WIDTH = 270;
const MINI_SIDEBAR_WIDTH = 76;

export default function Sidebar({
  isSidebarOpen,
  isMobileSidebarOpen,
  onSidebarClose,
}) {
  const theme = useTheme();
  const lgUp = useMediaQuery(theme.breakpoints.up("lg"));
  const { pathname } = useLocation();
  const { user, hasPermission, hasRole } = useAuth();
  const [isHovered, setIsHovered] = useState(false);

  const isExpanded = !lgUp || isHovered;
  const desktopDrawerWidth = isExpanded ? SIDEBAR_WIDTH : MINI_SIDEBAR_WIDTH;

  const canSeeItem = (item) =>
    (!item.permission || hasPermission(item.permission)) &&
    (!item.requiredRole || hasRole(item.requiredRole));

  const visibleItems = useMemo(() => {
    const filtered = [];
    for (let i = 0; i < Menuitems.length; i += 1) {
      const item = Menuitems[i];
      if (item.navlabel) {
        let hasVisibleChild = false;
        for (let j = i + 1; j < Menuitems.length; j += 1) {
          if (Menuitems[j].navlabel) break;
          if (canSeeItem(Menuitems[j])) {
            hasVisibleChild = true;
            break;
          }
        }
        if (hasVisibleChild) {
          filtered.push(item);
        }
      } else if (canSeeItem(item)) {
        filtered.push(item);
      }
    }
    return filtered;
  }, [hasPermission, hasRole]);

  const userInitial = (user?.full_name || user?.email || "U")[0].toUpperCase();

  const sidebarContent = (
    <Box
      sx={{
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        bgcolor: "background.paper",
        overflowX: "hidden",
      }}
    >
      <Box sx={{ display: "flex", flexDirection: "column", minHeight: 0, flexGrow: 1 }}>
        {/* Brand Logo */}
        <Box
          sx={{
            px: isExpanded ? 3 : 1.5,
            py: 2.25,
            display: "flex",
            alignItems: "center",
            justifyContent: isExpanded ? "space-between" : "center",
            minHeight: 72,
            borderBottom: 1,
            borderColor: "divider",
          }}
        >
          {isExpanded ? (
            <ModernizeLogo to="/dashboard" showSubtitle />
          ) : (
            <Box
              component={NavLink}
              to="/dashboard"
              sx={{
                width: 40,
                height: 40,
                borderRadius: "10px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                textDecoration: "none",
                overflow: "hidden",
              }}
            >
              <Box
                component="img"
                src="/favicon.png"
                alt="Vidhyum"
                sx={{ width: 34, height: 34, objectFit: "contain" }}
              />
            </Box>
          )}
        </Box>

        {/* Navigation Items */}
        <Box
          sx={{
            px: isExpanded ? 2 : 1.25,
            py: 1,
            overflowY: "auto",
            flexGrow: 1,
            scrollbarWidth: "none",
            msOverflowStyle: "none",
            "&::-webkit-scrollbar": { display: "none" },
          }}
        >
          <List sx={{ pt: 0 }}>
            {visibleItems.map((item) => {
              if (item.navlabel) {
                return (
                  <Box
                    key={item.subheader}
                    sx={{
                      height: 34,
                      display: "flex",
                      alignItems: "center",
                      px: isExpanded ? 1.5 : 0.5,
                    }}
                  >
                    {isExpanded ? (
                      <Typography
                        variant="caption"
                        sx={{
                          fontWeight: 700,
                          fontSize: "11px",
                          letterSpacing: "0.6px",
                          color: "text.secondary",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {item.subheader}
                      </Typography>
                    ) : (
                      <Divider sx={{ width: "100%" }} />
                    )}
                  </Box>
                );
              }

              const Icon = item.icon;
              const isSelected =
                pathname === item.href ||
                (item.href !== "/dashboard" && pathname.startsWith(`${item.href}/`));

              const row = (
                <ListItemButton
                  key={item.id}
                  component={NavLink}
                  to={item.href}
                  selected={isSelected}
                  onClick={() => {
                    if (!lgUp) onSidebarClose();
                  }}
                  sx={{
                    mb: 0.5,
                    height: 44,
                    py: 0,
                    px: isExpanded ? 1.75 : 1,
                    justifyContent: isExpanded ? "flex-start" : "center",
                    borderRadius: "9px",
                    transition: "all 0.16s ease",
                    color: isSelected ? "#FFFFFF" : "text.primary",
                    background: isSelected
                      ? "linear-gradient(90deg, #6C4CF1 0%, #5638D8 100%)"
                      : "transparent",
                    boxShadow: isSelected
                      ? "0 6px 14px rgba(108, 76, 241, 0.28)"
                      : "none",
                    "&.Mui-selected": {
                      background: "linear-gradient(90deg, #6C4CF1 0%, #5638D8 100%)",
                      color: "#FFFFFF",
                      "& .MuiListItemIcon-root": {
                        color: "#FFFFFF",
                      },
                      "&:hover": {
                        background: "linear-gradient(90deg, #5F40E3 0%, #4C30C4 100%)",
                        color: "#FFFFFF",
                        "& .MuiListItemIcon-root": {
                          color: "#FFFFFF",
                        },
                      },
                    },
                    "&:hover": {
                      backgroundColor: isSelected ? undefined : "#F1EEFE",
                      color: isSelected ? "#FFFFFF" : "#5638D8",
                      "& .MuiListItemIcon-root": {
                        color: isSelected ? "#FFFFFF" : "#6C4CF1",
                      },
                    },
                  }}
                >
                  <ListItemIcon
                    sx={{
                      minWidth: isExpanded ? 34 : 0,
                      justifyContent: "center",
                      color: isSelected ? "#FFFFFF" : "text.secondary",
                    }}
                  >
                    <Icon size={20} stroke={1.75} />
                  </ListItemIcon>
                  {isExpanded ? (
                    <ListItemText
                      primary={item.title}
                      primaryTypographyProps={{
                        fontSize: "0.875rem",
                        fontWeight: isSelected ? 700 : 500,
                        noWrap: true,
                      }}
                    />
                  ) : null}
                </ListItemButton>
              );

              return isExpanded ? (
                row
              ) : (
                <Tooltip key={item.id} title={item.title} placement="right">
                  {row}
                </Tooltip>
              );
            })}
          </List>
        </Box>
      </Box>

      {/* Bottom Storefront Link & User Role Summary */}
      <Box sx={{ p: isExpanded ? 2 : 1.5, borderTop: "1px solid #F1F5F9" }}>
        {isExpanded ? (
          <Stack spacing={1.5}>
            <Button
              component="a"
              href="http://localhost:5174"
              target="_blank"
              rel="noopener noreferrer"
              fullWidth
              size="small"
              variant="outlined"
              endIcon={<IconExternalLink size={15} />}
              sx={{ borderRadius: "8px", textTransform: "none", fontWeight: 600 }}
            >
              Open Vidhyum Store
            </Button>
            <Box
              component={NavLink}
              to="/profile"
              onClick={() => {
                if (!lgUp) onSidebarClose();
              }}
              sx={{
                display: "block",
                width: "100%",
                p: 1.75,
                borderRadius: "9px",
                bgcolor: "primary.light",
                textDecoration: "none",
                cursor: "pointer",
                transition: "filter 140ms ease",
                "&:hover": { filter: "brightness(0.96)" },
              }}
            >
              <Typography variant="subtitle2" fontWeight={700} color="text.primary" noWrap>
                {user?.full_name || "Signed In"}
              </Typography>
              <Stack direction="row" spacing={1} alignItems="center" mt={0.75}>
                <Chip
                  label={user?.role?.name || "User"}
                  size="small"
                  color="primary"
                  sx={{ height: 22, fontSize: "11px" }}
                />
                <Typography variant="body2" color="text.secondary" noWrap>
                  {user?.permissions?.length || 0} perms
                </Typography>
              </Stack>
            </Box>
          </Stack>
        ) : (
          <Stack spacing={1.25} alignItems="center">
            <Tooltip title="Open Vidhyum Store" placement="right">
              <Box
                component="a"
                href="http://localhost:5174"
                target="_blank"
                rel="noopener noreferrer"
                sx={{
                  width: 38,
                  height: 38,
                  borderRadius: "9px",
                  border: "1px solid #E5EAEF",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "primary.main",
                  "&:hover": { bgcolor: "primary.light" },
                }}
              >
                <IconExternalLink size={18} />
              </Box>
            </Tooltip>
            <Tooltip title={`${user?.full_name || "User"} (${user?.role?.name || "User"})`} placement="right">
              <Avatar
                component={NavLink}
                to="/profile"
                onClick={() => {
                  if (!lgUp) onSidebarClose();
                }}
                sx={{
                  width: 38,
                  height: 38,
                  bgcolor: "primary.light",
                  color: "primary.main",
                  fontWeight: 700,
                  fontSize: "0.95rem",
                  textDecoration: "none",
                  cursor: "pointer",
                }}
              >
                {userInitial}
              </Avatar>
            </Tooltip>
          </Stack>
        )}
      </Box>
    </Box>
  );

  if (lgUp) {
    return (
      <Box
        sx={{
          width: isSidebarOpen ? MINI_SIDEBAR_WIDTH : 0,
          flexShrink: 0,
        }}
      >
        <Drawer
          anchor="left"
          open={isSidebarOpen}
          variant="permanent"
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
          PaperProps={{
            sx: {
              width: desktopDrawerWidth,
              zIndex: 1250,
              boxSizing: "border-box",
              borderRight: `1px solid ${theme.palette.divider}`,
              boxShadow: isHovered ? "0 12px 32px rgba(15, 23, 42, 0.10)" : "none",
              transition: "width 200ms cubic-bezier(0.2, 0, 0, 1), box-shadow 200ms ease",
              overflowX: "hidden",
            },
          }}
        >
          {sidebarContent}
        </Drawer>
      </Box>
    );
  }

  return (
    <Drawer
      anchor="left"
      open={isMobileSidebarOpen}
      onClose={onSidebarClose}
      variant="temporary"
      PaperProps={{
        sx: {
          width: SIDEBAR_WIDTH,
          boxShadow: (t) => t.shadows[8],
        },
      }}
    >
      {sidebarContent}
    </Drawer>
  );
}