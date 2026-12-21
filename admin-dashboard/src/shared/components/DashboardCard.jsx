import { Box, Card, CardContent, Stack, Typography } from "@mui/material";

export default function DashboardCard({
  title,
  subtitle,
  children,
  action,
  footer,
  cardheading,
  headtitle,
  headsubtitle,
  middlecontent,
  sx,
}) {
  return (
    <Card sx={{ padding: 0, ...sx }} elevation={0}>
      {cardheading ? (
        <CardContent>
          <Typography variant="h5">{headtitle}</Typography>
          {headsubtitle ? (
            <Typography variant="subtitle2" color="text.secondary">
              {headsubtitle}
            </Typography>
          ) : null}
        </CardContent>
      ) : (
        <CardContent sx={{ p: "24px" }}>
          {title ? (
            <Stack
              direction="row"
              spacing={2}
              justifyContent="space-between"
              alignItems="center"
              mb={3}
            >
              <Box>
                <Typography variant="h5">{title}</Typography>
                {subtitle ? (
                  <Typography variant="subtitle2" color="text.secondary" mt={0.5}>
                    {subtitle}
                  </Typography>
                ) : null}
              </Box>
              {action}
            </Stack>
          ) : null}
          {children}
        </CardContent>
      )}
      {middlecontent}
      {footer}
    </Card>
  );
}
