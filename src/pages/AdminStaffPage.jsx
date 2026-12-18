import { useCallback, useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { Mail, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";

const selectCls = "h-10 rounded-md border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring";
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export default function AdminStaffPage() {
  const { user, loading, hasPermission } = useAuth();
  const canManageUsers = hasPermission("users:read");
  const [data, setData] = useState({ users: [], invites: [], staffRoles: [] });
  const [email, setEmail] = useState("");
  const [staffRole, setStaffRole] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await api("/admin/users", { auth: true });
      setData(d);
      setStaffRole((r) => r || d.staffRoles[0] || "");
    } catch (err) {
      toast.error(err.message);
    }
  }, []);

  useEffect(() => {
    if (canManageUsers) load();
  }, [canManageUsers, load]);

  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  if (!canManageUsers) return <Navigate to="/account" replace />;

  const assign = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api("/admin/staff", { method: "POST", auth: true, body: { email, staffRole } });
      toast.success(r.message);
      setEmail("");
      load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const changeRole = async (id, role, sr) => {
    try {
      await api(`/admin/users/${id}`, { method: "PATCH", auth: true, body: { role, staffRole: sr } });
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const removeInvite = async (mail) => {
    await api(`/admin/invites/${encodeURIComponent(mail)}`, { method: "DELETE", auth: true });
    load();
  };

  const buyers = data.users.filter((u) => u.role === "buyer");
  const staff = data.users.filter((u) => u.role === "staff");

  return (
    <div className="min-h-screen bg-muted/30">
      <Header />
      <main className="container mx-auto max-w-4xl space-y-8 px-4 py-10">
        <div>
          <h1 className="text-2xl font-bold">User Management</h1>
          <p className="text-sm text-muted-foreground">Assign staff roles. Everyone else is a buyer by default.</p>
        </div>

        <form onSubmit={assign} className="space-y-4 rounded-2xl border bg-card p-6 shadow-sm">
          <h2 className="font-semibold">Add a staff member</h2>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-2">
              <Label htmlFor="staff-email">Email</Label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input id="staff-email" type="email" required placeholder="staff@example.com" className="pl-9" value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="staff-role">Role</Label>
              <select id="staff-role" className={selectCls} value={staffRole} onChange={(e) => setStaffRole(e.target.value)}>
                {data.staffRoles.map((r) => <option key={r} value={r}>{cap(r)}</option>)}
              </select>
            </div>
            <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Assign role"}</Button>
          </div>
          <p className="text-xs text-muted-foreground">
            New emails get an invitation. They confirm their email with an OTP on the sign-up page, then become staff with this role.
          </p>
        </form>

        {data.invites.length > 0 && (
          <section className="space-y-2">
            <h2 className="font-semibold">Pending invitations</h2>
            <div className="divide-y rounded-2xl border bg-card">
              {data.invites.map((i) => (
                <div key={i.email} className="flex items-center justify-between px-4 py-3 text-sm">
                  <span>{i.email} <span className="ml-2 rounded bg-muted px-2 py-0.5 text-xs">{cap(i.staffRole)}</span></span>
                  <Button variant="ghost" size="icon" onClick={() => removeInvite(i.email)} aria-label="Cancel invitation">
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="space-y-2">
          <h2 className="font-semibold">Staff ({staff.length})</h2>
          <div className="divide-y rounded-2xl border bg-card">
            {staff.length === 0 && <p className="px-4 py-3 text-sm text-muted-foreground">No staff yet.</p>}
            {staff.map((u) => (
              <div key={u.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                <span>{u.name} <span className="text-muted-foreground">· {u.email}</span></span>
                <div className="flex items-center gap-2">
                  <select className={selectCls} value={u.staffRole} onChange={(e) => changeRole(u.id, "staff", e.target.value)}>
                    {data.staffRoles.map((r) => <option key={r} value={r}>{cap(r)}</option>)}
                  </select>
                  <Button variant="outline" size="sm" onClick={() => changeRole(u.id, "buyer")}>Make buyer</Button>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-2">
          <h2 className="font-semibold">Buyers ({buyers.length})</h2>
          <div className="divide-y rounded-2xl border bg-card">
            {buyers.length === 0 && <p className="px-4 py-3 text-sm text-muted-foreground">No buyers yet.</p>}
            {buyers.map((u) => (
              <div key={u.id} className="flex items-center justify-between px-4 py-3 text-sm">
                <span>{u.name} <span className="text-muted-foreground">· {u.email} · {u.phone}</span></span>
              </div>
            ))}
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
