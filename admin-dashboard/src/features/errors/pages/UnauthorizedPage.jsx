import { Box, Button, Card, CardContent, Chip, Stack, Typography } from "@mui/material";
import { IconArrowLeft, IconLockAccess } from "@tabler/icons-react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "@/features/auth/context/AuthContext";

export default function UnauthorizedPage() {
  const location = useLocation();
  const { user, isAuthenticated } = useAuth();
  const requiredPermission = location.state?.requiredPermission;

  return (
    <Box
      sx={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        p: 2,
      }}
    >
      <Card sx={{ width: "100%", maxWidth: 460, textAlign: "center", p: 2 }} elevation={0}>
        <CardContent>
          <Stack spacing={2} alignItems="center">
            <Box
              sx={{
                width: 68,
                height: 68,
                borderRadius: "14px",
                bgcolor: "error.light",
                color: "error.main",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <IconLockAccess size={36} stroke={1.75} />
            </Box>

            <Typography variant="h2" fontWeight={700} color="error.main">
              403
            </Typography>

            <Typography variant="h4" fontWeight={700}>
              Access Denied
            </Typography>

            <Typography variant="body1" color="text.secondary">
              You do not have permission to view this page. Contact an administrator if you need
              additional access.
            </Typography>

            <Stack direction="row" spacing={1} justifyContent="center" flexWrap="wrap" useFlexGap>
              {user?.role?.name ? (
                <Chip
                  label={`Role: ${user.role.name}`}
                  size="small"
                  sx={{ bgcolor: "primary.light", color: "primary.main" }}
                />
              ) : null}
              {requiredPermission ? (
                <Chip
                  label={`Required: ${requiredPermission}`}
                  size="small"
                  sx={{ bgcolor: "error.light", color: "error.dark" }}
                />
              ) : null}
            </Stack>

            <Button
              component={Link}
              to={isAuthenticated ? "/dashboard" : "/auth/login"}
              variant="contained"
              color="primary"
              startIcon={<IconArrowLeft size={18} />}
              sx={{ mt: 1 }}
            >
              {isAuthenticated ? "Back to Dashboard" : "Go to Login"}
            </Button>
          </Stack>
        </CardContent>
      </Card>
    </Box>
  );
}
