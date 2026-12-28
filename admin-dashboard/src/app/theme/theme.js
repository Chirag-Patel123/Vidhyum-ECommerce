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
    divider: "#E8EBF4",
    background: {
      ...DefaultColors.background,
      default: "#F5F6FB",
      paper: "#FFFFFF",
    },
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
          backgroundColor: "#F5F6FB",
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
          borderRadius: "14px",
          border: `1px solid ${DefaultColors.divider}`,
          boxShadow: "0 4px 16px rgba(108, 76, 241, 0.05)",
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
    MuiTableCell: {
      styleOverrides: {
        root: {
          padding: "14px 16px",
          borderBottomColor: "#EEF2F6",
        },
        sizeSmall: {
          padding: "12px 14px",
        },
        head: {
          fontWeight: 700,
          fontSize: "0.75rem",
          textTransform: "uppercase",
          letterSpacing: "0.04em",
          color: "#64748B",
          backgroundColor: "#F8FAFC",
          borderBottom: "1px solid #E2E8F0",
        },
      },
    },
    MuiDialog: {
      styleOverrides: {
        paper: {
          borderRadius: "12px",
          border: "1px solid #E2E8F0",
          boxShadow: "0 20px 50px rgba(15, 23, 42, 0.12)",
        },
      },
    },
    MuiDialogTitle: {
      styleOverrides: {
        root: {
          padding: "20px 24px 12px",
          fontWeight: 700,
          borderBottom: "1px solid #E2E8F0",
        },
      },
    },
    MuiDialogContent: {
      styleOverrides: {
        root: {
          padding: "20px 24px",
        },
      },
    },
    MuiDialogActions: {
      styleOverrides: {
        root: {
          padding: "16px 24px",
          borderTop: "1px solid #E2E8F0",
          backgroundColor: "#F8FAFC",
        },
      },
    },
  },
});

export default baselightTheme;
