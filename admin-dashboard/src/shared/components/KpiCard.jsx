import { Box, Card, Stack, Typography } from "@mui/material";

export default function KpiCard({ label, value, color = "text.primary", icon, iconBg = "#F1F5F9" }) {
  return (
    <Card
      elevation={0}
      sx={{
        p: 2.5,
        border: "1px solid",
        borderColor: "divider",
        borderRadius: 2.5,
        height: "100%",
      }}
    >
      <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={2}>
        <Box sx={{ minWidth: 0 }}>
          <Typography
            variant="caption"
            fontWeight={600}
            color="text.secondary"
            sx={{ textTransform: "uppercase", letterSpacing: "0.04em", display: "block", mb: 0.75 }}
          >
            {label}
          </Typography>
          <Typography variant="h4" fontWeight={700} color={color} noWrap>
            {value}
          </Typography>
        </Box>
        {icon ? (
          <Box
            sx={{
              width: 44,
              height: 44,
              borderRadius: 2,
              bgcolor: iconBg,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            {icon}
          </Box>
        ) : null}
      </Stack>
    </Card>
  );
}
