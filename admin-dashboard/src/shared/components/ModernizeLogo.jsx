import { Box, Stack, Typography } from "@mui/material";
import { Link } from "react-router-dom";

export default function ModernizeLogo({ to = "/dashboard", showSubtitle = false }) {
  return (
    <Stack
      component={Link}
      to={to}
      direction="column"
      spacing={0.35}
      alignItems={showSubtitle ? "flex-start" : "center"}
      sx={{ color: "text.primary", textDecoration: "none" }}
    >
      <Box
        component="img"
        src="/vidhyum-logo.svg"
        alt="Vidhyum Electrosystems Pvt Ltd"
        sx={{
          height: showSubtitle ? 40 : 48,
          width: "auto",
          maxWidth: showSubtitle ? 185 : 220,
          objectFit: "contain",
          display: "block",
        }}
      />
      {showSubtitle ? (
        <Typography variant="caption" color="text.secondary" lineHeight={1.2} sx={{ pl: 0.5 }}>
          Admin &amp; Operations Console
        </Typography>
      ) : null}
    </Stack>
  );
}
