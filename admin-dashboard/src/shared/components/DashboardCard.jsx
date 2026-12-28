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
    <Card
      sx={{
        padding: 0,
        border: "1px solid",
        borderColor: "divider",
        borderRadius: 2.5,
        ...sx,
      }}
      elevation={0}
    >
      {cardheading ? (
        <CardContent sx={{ p: { xs: 2.5, sm: 3 } }}>
          <Typography variant="h5" fontWeight={600}>{headtitle}</Typography>
          {headsubtitle ? (
            <Typography variant="body2" color="text.secondary" mt={0.5}>
              {headsubtitle}
            </Typography>
          ) : null}
        </CardContent>
      ) : (
        <CardContent sx={{ p: { xs: 2.5, sm: 3.5 } }}>
          {title ? (
            <Stack
              direction="row"
              spacing={2}
              justifyContent="space-between"
              alignItems="center"
              mb={2.5}
            >
              <Box>
                <Typography variant="h5" fontWeight={600}>{title}</Typography>
                {subtitle ? (
                  <Typography variant="body2" color="text.secondary" mt={0.5}>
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
