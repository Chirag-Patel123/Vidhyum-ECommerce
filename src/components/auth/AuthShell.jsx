import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import logo from "@/assets/logo.svg";

export function AuthShell({ title, subtitle, children, footer }) {
  return (
    <div className="min-h-screen bg-muted/30">
      <Header />
      <div className="container mx-auto flex min-h-[70vh] items-center justify-center px-4 py-10">
        <div className="w-full max-w-md rounded-2xl border bg-card p-8 shadow-sm">
          <div className="mb-6 text-center">
            <img src={logo} alt="Vidhyum" className="mx-auto mb-3 h-12 w-auto" />
            <h1 className="text-2xl font-bold">{title}</h1>
            {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
          </div>
          {children}
          {footer && <div className="mt-4 text-center text-sm">{footer}</div>}
        </div>
      </div>
      <Footer />
    </div>
  );
}

export function FieldError({ children }) {
  return children ? <p className="text-xs text-destructive">{children}</p> : null;
}
