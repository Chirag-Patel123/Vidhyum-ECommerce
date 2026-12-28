import { CssBaseline, ThemeProvider } from "@mui/material";
import { BrowserRouter } from "react-router-dom";
import Router from "@/app/router/AppRouter";
import { AuthProvider } from "@/features/auth/context/AuthContext";
import { baselightTheme } from "@/app/theme/theme";

export default function App() {
  return (
    <ThemeProvider theme={baselightTheme}>
      <CssBaseline />
      <BrowserRouter>
        <AuthProvider>
          <Router />
        </AuthProvider>
      </BrowserRouter>
    </ThemeProvider>
  );
}
