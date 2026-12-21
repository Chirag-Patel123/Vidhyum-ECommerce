import {
  Avatar,
  Box,
  Button,
  Chip,
  Divider,
  IconButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Stack,
  Typography,
} from "@mui/material";
import { IconLayoutDashboard, IconLogout, IconUser } from "@tabler/icons-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/features/auth/context/AuthContext";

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
          alt={user?.full_name || "User"}
          sx={{
            width: 36,
            height: 36,
            bgcolor: "primary.main",
            fontSize: "0.875rem",
            fontWeight: 600,
          }}
        >
          {getInitials(user?.full_name)}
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
            width: 240,
            mt: 1,
            p: 1.5,
            borderRadius: "7px",
            border: "1px solid #E5EAEF",
            boxShadow: "0 9px 17.5px rgba(0, 0, 0, 0.08)",
          },
        }}
      >
        <Box sx={{ px: 1, py: 0.75 }}>
          <Typography variant="subtitle2" fontWeight={700} noWrap>
            {user?.full_name}
          </Typography>
          <Typography variant="body2" color="text.secondary" noWrap>
            {user?.email}
          </Typography>
          <Stack direction="row" spacing={1} mt={1}>
            <Chip
              label={user?.role?.name || "User"}
              size="small"
              sx={{
                height: 22,
                fontSize: "11px",
                bgcolor: "primary.light",
                color: "primary.main",
              }}
            />
          </Stack>
        </Box>

        <Divider sx={{ my: 1 }} />

        <MenuItem onClick={() => handleNavigate("/profile")} sx={{ borderRadius: "7px" }}>
          <ListItemIcon>
            <IconUser size={18} />
          </ListItemIcon>
          <ListItemText primary="My Profile" />
        </MenuItem>

        <MenuItem onClick={() => handleNavigate("/dashboard")} sx={{ borderRadius: "7px" }}>
          <ListItemIcon>
            <IconLayoutDashboard size={18} />
          </ListItemIcon>
          <ListItemText primary="Dashboard" />
        </MenuItem>

        <Box mt={1.25} px={0.5}>
          <Button
            variant="outlined"
            color="primary"
            fullWidth
            startIcon={<IconLogout size={17} />}
            onClick={handleLogout}
          >
            Logout
          </Button>
        </Box>
      </Menu>
    </Box>
  );
}
