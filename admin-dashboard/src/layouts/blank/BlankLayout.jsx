import { Box } from "@mui/material";
import { Outlet } from "react-router-dom";

export default function BlankLayout() {
  return (
    <Box
      sx={{
        minHeight: "100vh",
        width: "100%",
        position: "relative",
        "&:before": {
          content: '""',
          background: "radial-gradient(#d2f1df, #d3d7fa, #bad8f4)",
          backgroundSize: "400% 400%",
          position: "absolute",
          inset: 0,
          opacity: 0.38,
          zIndex: 0,
        },
        "& > *": {
          position: "relative",
          zIndex: 1,
        },
      }}
    >
      <Outlet />
    </Box>
  );
}
