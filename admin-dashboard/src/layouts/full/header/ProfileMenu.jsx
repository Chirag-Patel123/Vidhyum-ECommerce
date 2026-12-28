import {
  Avatar,
  Box,
  Button,
  IconButton,
  Menu,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
import { IconExternalLink, IconPower, IconUser } from "@tabler/icons-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/features/auth/context/AuthContext";

const STOREFRONT_URL = import.meta.env.VITE_STOREFRONT_URL || "http://localhost:5174";

function getInitials(name) {
  if (!name) return "U";
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0][0].toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function ProfileMenu() {
  const [anchorEl, setAnchorEl] = useState(null);
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const open = Boolean(anchorEl);
  const displayName = user?.full_name || user?.username || user?.email || "User";

  const handleOpen = (event) => setAnchorEl(event.currentTarget);
  const handleClose = () => setAnchorEl(null);

  const handleNavigate = (path) => {
    handleClose();
    navigate(path);
  };

  const handleLogout = async () => {
    handleClose();
    await logout();
    navigate("/auth/login", { replace: true });
  };

  return (
    <Box>
      <IconButton
        size="large"
        color="inherit"
        aria-label="Open user menu"
        aria-controls="profile-menu"
        aria-haspopup="true"
        onClick={handleOpen}
        sx={{
          p: 0.5,
          ...(open && { bgcolor: "primary.light" }),
        }}
      >
        <Avatar
          src={user?.avatar_url || undefined}
          alt={displayName}
          sx={{
            width: 36,
            height: 36,
            bgcolor: "primary.main",
            fontSize: "0.875rem",
            fontWeight: 600,
          }}
        >
          {getInitials(displayName)}
        </Avatar>
      </IconButton>

      <Menu
        id="profile-menu"
        anchorEl={anchorEl}
        keepMounted
        open={open}
        onClose={handleClose}
        anchorOrigin={{ horizontal: "right", vertical: "bottom" }}
        transformOrigin={{ horizontal: "right", vertical: "top" }}
        PaperProps={{
          sx: {
            width: 248,
            mt: 1,
            p: 1,
            borderRadius: "12px",
            border: "1px solid #E2E8F0",
            boxShadow: "0 12px 32px rgba(15, 23, 42, 0.10)",
            bgcolor: "#FFFFFF",
          },
        }}
        MenuListProps={{ sx: { p: 0 } }}
      >
        <Stack spacing={0.75}>
          {/* Row 1: User Name pill + Open Buyer Storefront button */}
          <Stack direction="row" spacing={0.75} alignItems="stretch">
            <Button
              onClick={() => handleNavigate("/profile")}
              sx={{
                flexGrow: 1,
                minWidth: 0,
                justifyContent: "flex-start",
                gap: 1.25,
                px: 1.5,
                py: 1.15,
                borderRadius: "9px",
                bgcolor: "#F1F5F9",
                color: "#0F172A",
                textTransform: "none",
                "&:hover": { bgcolor: "#E2E8F0" },
              }}
            >
              <IconUser size={18} color="#475569" style={{ flexShrink: 0 }} />
              <Typography variant="body2" fontWeight={600} noWrap>
                {displayName}
              </Typography>
            </Button>

            <Tooltip title="Open Buyer Storefront">
              <IconButton
                component="a"
                href={STOREFRONT_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={handleClose}
                sx={{
                  width: 44,
                  borderRadius: "9px",
                  bgcolor: "#F1F5F9",
                  color: "#475569",
                  "&:hover": { bgcolor: "#E2E8F0", color: "#0F172A" },
                }}
              >
                <IconExternalLink size={18} />
              </IconButton>
            </Tooltip>
          </Stack>

          {/* Row 2: Logout */}
          <Button
            onClick={handleLogout}
            fullWidth
            sx={{
              justifyContent: "flex-start",
              gap: 1.25,
              px: 1.5,
              py: 1.15,
              borderRadius: "9px",
              bgcolor: "#FEF2F2",
              color: "#DC2626",
              fontWeight: 600,
              textTransform: "none",
              "&:hover": { bgcolor: "#FEE2E2" },
            }}
          >
            <IconPower size={18} />
            Logout
          </Button>
        </Stack>
      </Menu>
    </Box>
  );
}
