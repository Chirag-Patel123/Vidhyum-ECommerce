import { createTheme } from "@mui/material/styles";
import DefaultColors from "./DefaultColors";
import Typography from "./Typography";

export const baselightTheme = createTheme({
  direction: "ltr",
  palette: {
    mode: "light",
    primary: DefaultColors.primary,
    secondary: DefaultColors.secondary,
    success: DefaultColors.success,
    info: DefaultColors.info,
    warning: DefaultColors.warning,
    error: DefaultColors.error,
    grey: DefaultColors.grey,
    text: DefaultColors.text,
    divider: DefaultColors.divider,
    background: DefaultColors.background,
    action: {
      disabledBackground: "rgba(73, 82, 88, 0.12)",
      hoverOpacity: 0.02,
      hover: "#F6F9FC",
    },
  },
  typography: Typography,
  shape: {
    borderRadius: 7,
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        body: {
          backgroundColor: DefaultColors.background.default,
          color: DefaultColors.text.primary,
          margin: 0,
        },
        a: {
          textDecoration: "none",
        },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: {
          borderRadius: "7px",
          border: `1px solid ${DefaultColors.divider}`,
          boxShadow: "0 9px 17.5px rgba(0, 0, 0, 0.05)",
          backgroundImage: "none",
        },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: {
          backgroundImage: "none",
        },
      },
    },
    MuiButton: {
      styleOverrides: {
        root: {
          textTransform: "none",
          borderRadius: "7px",
          fontWeight: 600,
          boxShadow: "none",
          "&:hover": {
            boxShadow: "none",
          },
        },
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          borderRadius: "7px",
          "& .MuiOutlinedInput-notchedOutline": {
            borderColor: "#DFE5EF",
          },
          "&:hover .MuiOutlinedInput-notchedOutline": {
            borderColor: DefaultColors.primary.main,
          },
        },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: {
          borderRadius: "6px",
          fontWeight: 600,
        },
      },
    },
  },
});

export default baselightTheme;
