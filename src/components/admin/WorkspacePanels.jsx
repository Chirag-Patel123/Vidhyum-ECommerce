import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  FileText,
  Mail,
  Pencil,
  Plus,
  Send,
  Trash2,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { brands, categories } from "@/data/products";
import { api } from "@/lib/api";
import { downloadInvoice } from "@/lib/invoice";
import { useAuth } from "@/contexts/AuthContext";

const selectCls =
  "h-10 rounded-md border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring";
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : "");

const EMPTY_PROD = {
  id: null,
  name: "",
  brand: brands[0],
  category: categories[0].slug,
  sku: "",
  price: "",
  originalPrice: "",
  stockQuantity: "25",
  image: "/products/relay-module.svg",
  description: "",
};

export function UsersAndRolesPanel() {
  const { user, hasPermission } = useAuth();
  const [usersData, setUsersData] = useState({
    users: [],
    invites: [],
    staffRoles: [],
    assignableRoles: [],
    roleLabels: {},
  });
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("staff");
  const [inviteStaffRole, setInviteStaffRole] = useState("support");
  const [savingUser, setSavingUser] = useState(false);

  const loadUsers = useCallback(async () => {
    try {
      const d = await api("/admin/users", { auth: true });
      setUsersData(d);
      setInviteRole((r) => (d.assignableRoles?.includes(r) ? r : d.assignableRoles?.[0] || "staff"));
      setInviteStaffRole((sr) => sr || d.staffRoles?.[0] || "support");
    } catch (err) {
      toast.error(err.message);
    }
  }, []);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const assignUserRole = async (e) => {
    e.preventDefault();
    setSavingUser(true);
    try {
      const r = await api("/admin/users/role", {
        method: "POST",
        auth: true,
        body: { email: inviteEmail, role: inviteRole, staffRole: inviteStaffRole },
      });
      toast.success(r.message);
      setInviteEmail("");
      loadUsers();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSavingUser(false);
    }
  };

  const updateUserRole = async (id, role, staffRole) => {
    try {
      await api(`/admin/users/${id}`, {
        method: "PATCH",
        auth: true,
        body: { role, staffRole },
      });
      toast.success("Role updated.");
      loadUsers();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const removeInvite = async (mail) => {
    try {
      await api(`/admin/invites/${encodeURIComponent(mail)}`, { method: "DELETE", auth: true });
      toast.success("Invitation removed.");
      loadUsers();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-6">
      {hasPermission("users:manage") && (
        <form onSubmit={assignUserRole} className="space-y-4 rounded-2xl border bg-card p-6 shadow-sm">
          <h2 className="font-semibold">Assign or Invite Team Role</h2>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1 space-y-2">
              <Label htmlFor="rb-email">Email</Label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="rb-email"
                  type="email"
                  required
                  placeholder="team@vidhyum.in"
                  className="pl-9"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="rb-role">RBAC Role</Label>
              <select
                id="rb-role"
                className={selectCls}
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value)}
              >
                {(usersData.assignableRoles || []).map((r) => (
                  <option key={r} value={r}>
                    {usersData.roleLabels?.[r] || cap(r)}
                  </option>
                ))}
              </select>
            </div>
            {inviteRole === "staff" && (
              <div className="space-y-2">
                <Label htmlFor="rb-sub">Staff Team</Label>
                <select
                  id="rb-sub"
                  className={selectCls}
                  value={inviteStaffRole}
                  onChange={(e) => setInviteStaffRole(e.target.value)}
                >
                  {(usersData.staffRoles || []).map((sr) => (
                    <option key={sr} value={sr}>{cap(sr)}</option>
                  ))}
                </select>
              </div>
            )}
            <Button type="submit" disabled={savingUser}>
              {savingUser ? "Saving…" : "Assign Role"}
            </Button>
          </div>
        </form>
      )}

      {usersData.invites?.length > 0 && (
        <section className="space-y-2">
          <h3 className="font-semibold">Pending Invitations ({usersData.invites.length})</h3>
          <div className="divide-y rounded-2xl border bg-card">
            {usersData.invites.map((inv) => (
              <div key={inv.email} className="flex items-center justify-between px-4 py-3 text-sm">
                <span>
                  {inv.email}{" "}
                  <Badge variant="secondary" className="ml-2">
                    {usersData.roleLabels?.[inv.role] || inv.role}
                  </Badge>
                </span>
                {hasPermission("users:manage") && (
                  <Button variant="ghost" size="icon" onClick={() => removeInvite(inv.email)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="space-y-2">
        <h3 className="font-semibold">All Users ({usersData.users.length})</h3>
        <div className="divide-y rounded-2xl border bg-card">
          {usersData.users.map((u) => {
            const locked =
              u.id === user?.id ||
              u.role === "super_admin" ||
              (u.role === "admin" && !hasPermission("roles:assign_admin"));
            return (
              <div key={u.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                <div>
                  <p className="font-medium">
                    {u.name} <span className="text-muted-foreground">· {u.email}</span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Permissions: {(u.permissions || []).slice(0, 4).join(", ")}
                    {(u.permissions || []).length > 4 ? ` +${u.permissions.length - 4} more` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {locked || !hasPermission("users:manage") ? (
                    <Badge>{u.roleLabel || u.role}</Badge>
                  ) : (
                    <>
                      <select
                        className={selectCls}
                        value={u.role}
                        onChange={(e) => updateUserRole(u.id, e.target.value, u.staffRole || "support")}
                      >
                        {(usersData.assignableRoles || []).map((r) => (
                          <option key={r} value={r}>
                            {usersData.roleLabels?.[r] || cap(r)}
                          </option>
                        ))}
                      </select>
                      {u.role === "staff" && (
                        <select
                          className={selectCls}
                          value={u.staffRole || "support"}
                          onChange={(e) => updateUserRole(u.id, "staff", e.target.value)}
                        >
                          {(usersData.staffRoles || []).map((sr) => (
                            <option key={sr} value={sr}>{cap(sr)}</option>
                          ))}
                        </select>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

export function CatalogSkuPanel() {
  const { hasPermission } = useAuth();
  const [catalog, setCatalog] = useState([]);
  const [skuSearch, setSkuSearch] = useState("");
  const [prodModalOpen, setProdModalOpen] = useState(false);
  const [prodForm, setProdForm] = useState(EMPTY_PROD);
  const [savingProd, setSavingProd] = useState(false);

  const loadCatalog = useCallback(async () => {
    try {
      const d = await api("/products");
      setCatalog(d.products || []);
    } catch (err) {
      toast.error(err.message);
    }
  }, []);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  const openNewProduct = () => {
    setProdForm(EMPTY_PROD);
    setProdModalOpen(true);
  };

  const openEditProduct = (p) => {
    setProdForm({
      id: p.id,
      name: p.name,
      brand: p.brand,
      category: p.category,
      sku: p.sku,
      price: String(p.price),
      originalPrice: p.originalPrice ? String(p.originalPrice) : "",
      stockQuantity: String(p.stockQuantity),
      image: p.image,
      description: p.description || "",
    });
    setProdModalOpen(true);
  };

  const saveProduct = async (e) => {
    e.preventDefault();
    setSavingProd(true);
    try {
      const payload = {
        name: prodForm.name,
        brand: prodForm.brand,
        category: prodForm.category,
        sku: prodForm.sku,
        price: Number(prodForm.price),
        originalPrice: prodForm.originalPrice ? Number(prodForm.originalPrice) : undefined,
        stockQuantity: Number(prodForm.stockQuantity),
        image: prodForm.image,
        description: prodForm.description,
      };
      if (prodForm.id) {
        await api(`/products/${prodForm.id}`, { method: "PUT", auth: true, body: payload });
        toast.success("Product updated.");
      } else {
        await api("/products", { method: "POST", auth: true, body: payload });
        toast.success("Product created.");
      }
      setProdModalOpen(false);
      loadCatalog();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSavingProd(false);
    }
  };

  const deleteProduct = async (id) => {
    try {
      await api(`/products/${id}`, { method: "DELETE", auth: true });
      toast.success("Product deleted.");
      loadCatalog();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const filteredCatalog = catalog.filter((p) => {
    const q = skuSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q) ||
      p.brand.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Input
          placeholder="Search SKUs by name, SKU code, brand, or category..."
          className="max-w-md"
          value={skuSearch}
          onChange={(e) => setSkuSearch(e.target.value)}
        />
        {hasPermission("products:write") && (
          <Button onClick={openNewProduct}>
            <Plus className="mr-1.5 h-4 w-4" /> Add Product / SKU
          </Button>
        )}
      </div>

      <div className="divide-y rounded-2xl border bg-card">
        {filteredCatalog.map((p) => (
          <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
            <div className="flex items-center gap-3 min-w-0">
              <img src={p.image} alt={p.name} className="h-10 w-10 rounded border bg-white object-contain p-1" />
              <div className="min-w-0">
                <p className="truncate font-medium">{p.name}</p>
                <p className="text-xs text-muted-foreground">
                  <span className="font-mono">{p.sku}</span> · {p.brand} · {p.category}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="text-right">
                <p className="font-bold">₹{Number(p.price).toLocaleString("en-IN")}</p>
                <p className={`text-xs ${p.inStock ? "text-success" : "text-destructive"}`}>
                  Stock: {p.stockQuantity}
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={() => openEditProduct(p)}>
                <Pencil className="mr-1 h-3.5 w-3.5" /> Edit
              </Button>
              {hasPermission("products:write") && (
                <Button variant="ghost" size="icon" className="text-destructive" onClick={() => deleteProduct(p.id)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>

      <Dialog open={prodModalOpen} onOpenChange={setProdModalOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{prodForm.id ? "Edit Product / SKU" : "Add New Product / SKU"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={saveProduct} className="grid gap-3 md:grid-cols-2">
            <div className="md:col-span-2">
              <Label>Product Name *</Label>
              <Input required value={prodForm.name} onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })} />
            </div>
            <div>
              <Label>Brand *</Label>
              <select className={`${selectCls} w-full`} value={prodForm.brand} onChange={(e) => setProdForm({ ...prodForm, brand: e.target.value })}>
                {brands.map((b) => <option key={b} value={b}>{b}</option>)}
              </select>
            </div>
            <div>
              <Label>Category *</Label>
              <select className={`${selectCls} w-full`} value={prodForm.category} onChange={(e) => setProdForm({ ...prodForm, category: e.target.value })}>
                {categories.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <Label>SKU *</Label>
              <Input required value={prodForm.sku} onChange={(e) => setProdForm({ ...prodForm, sku: e.target.value.toUpperCase() })} placeholder="VDH-CON-0099" />
            </div>
            <div>
              <Label>Stock Quantity *</Label>
              <Input required type="number" min={0} value={prodForm.stockQuantity} onChange={(e) => setProdForm({ ...prodForm, stockQuantity: e.target.value })} />
            </div>
            <div>
              <Label>Price (₹) *</Label>
              <Input required type="number" min={1} value={prodForm.price} onChange={(e) => setProdForm({ ...prodForm, price: e.target.value })} />
            </div>
            <div>
              <Label>Original Price (₹, optional)</Label>
              <Input type="number" min={0} value={prodForm.originalPrice} onChange={(e) => setProdForm({ ...prodForm, originalPrice: e.target.value })} />
            </div>
            <div className="md:col-span-2">
              <Label>Description *</Label>
              <Input required value={prodForm.description} onChange={(e) => setProdForm({ ...prodForm, description: e.target.value })} />
            </div>
            <div className="md:col-span-2 flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setProdModalOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={savingProd}>{savingProd ? "Saving…" : "Save Product"}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function OrdersFulfillmentPanel() {
  const [ordersData, setOrdersData] = useState({ orders: [], statuses: [] });

  const loadOrders = useCallback(async () => {
    try {
      const d = await api("/admin/orders", { auth: true });
      setOrdersData(d);
    } catch (err) {
      toast.error(err.message);
    }
  }, []);

  useEffect(() => {
    let active = true;
    api("/admin/orders", { auth: true })
      .then((d) => {
        if (active) setOrdersData(d);
      })
      .catch((err) => toast.error(err.message));
    return () => {
      active = false;
    };
  }, []);

  const updateOrderStatus = async (orderId, status) => {
    try {
      await api(`/admin/orders/${orderId}/status`, {
        method: "PATCH",
        auth: true,
        body: { status },
      });
      toast.success(`Order ${orderId} updated to ${status}.`);
      loadOrders();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">Order Fulfillment ({ordersData.orders.length})</h2>
      {ordersData.orders.length === 0 ? (
        <p className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">No customer orders yet.</p>
      ) : (
        <div className="space-y-3">
          {ordersData.orders.map((order) => (
            <div key={order.id} className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-card p-4 text-sm">
              <div>
                <p className="font-mono font-semibold">{order.id}</p>
                <p className="text-xs text-muted-foreground">
                  {order.userName} ({order.userEmail}) · {order.items.length} line item(s) · ₹{order.total.toLocaleString("en-IN")}
                </p>
                <p className="text-xs text-muted-foreground">
                  Ship to: {order.shipping.city}, {order.shipping.state} ({order.shipping.pinCode})
                </p>
              </div>
              <div className="flex items-center gap-3">
                <Badge variant={order.paymentStatus === "paid" ? "default" : "secondary"} className={order.paymentStatus === "paid" ? "bg-success" : ""}>
                  Pay: {order.paymentStatus}
                </Badge>
                <select
                  className={selectCls}
                  value={order.status}
                  onChange={(e) => updateOrderStatus(order.id, e.target.value)}
                >
                  {(ordersData.statuses || []).map((st) => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                </select>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function FinanceVerificationPanel() {
  const { hasPermission } = useAuth();
  const [financeData, setFinanceData] = useState({
    orders: [],
    payments: [],
    summary: { totalPaidRevenue: 0, pendingVerificationCount: 0, pendingPoCount: 0, capturedCount: 0 },
  });

  const loadFinance = useCallback(async () => {
    try {
      const d = await api("/admin/finance", { auth: true });
      setFinanceData(d);
    } catch (err) {
      toast.error(err.message);
    }
  }, []);

  useEffect(() => {
    let active = true;
    api("/admin/finance", { auth: true })
      .then((d) => {
        if (active) setFinanceData(d);
      })
      .catch((err) => toast.error(err.message));
    return () => {
      active = false;
    };
  }, []);

  const verifyPayment = async (orderId, action) => {
    try {
      await api(`/admin/orders/${orderId}/payment`, {
        method: "PATCH",
        auth: true,
        body: { action },
      });
      toast.success(action === "approve" ? `Payment approved for ${orderId}.` : `Payment rejected for ${orderId}.`);
      loadFinance();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs text-muted-foreground">Paid Revenue</p>
          <p className="mt-1 text-2xl font-bold">₹{financeData.summary.totalPaidRevenue.toLocaleString("en-IN")}</p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs text-muted-foreground">Captured Transactions</p>
          <p className="mt-1 text-2xl font-bold">{financeData.summary.capturedCount}</p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs text-muted-foreground">Pending Bank Transfers</p>
          <p className="mt-1 text-2xl font-bold">{financeData.summary.pendingVerificationCount}</p>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs text-muted-foreground">Pending Purchase Orders</p>
          <p className="mt-1 text-2xl font-bold">{financeData.summary.pendingPoCount}</p>
        </div>
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Orders & Payment Verification</h2>
        {financeData.orders.length === 0 ? (
          <p className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">No financial records yet.</p>
        ) : (
          financeData.orders.map((order) => {
            const needsVerify = ["pending_verification", "po_pending", "cod_pending"].includes(order.paymentStatus);
            return (
              <div key={order.id} className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-card p-4 text-sm">
                <div>
                  <p className="font-mono font-semibold">{order.id}</p>
                  <p className="text-xs text-muted-foreground">
                    {order.userEmail} · {order.paymentSummary || order.paymentMethod}
                    {order.paymentId ? ` · ${order.paymentId}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold mr-2">₹{order.total.toLocaleString("en-IN")}</span>
                  <Badge variant={order.paymentStatus === "paid" ? "default" : "secondary"} className={order.paymentStatus === "paid" ? "bg-success" : ""}>
                    {order.paymentStatus}
                  </Badge>
                  {needsVerify && hasPermission("finance:verify") && (
                    <>
                      <Button size="sm" variant="default" onClick={() => verifyPayment(order.id, "approve")}>
                        <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Approve
                      </Button>
                      <Button size="sm" variant="outline" className="text-destructive" onClick={() => verifyPayment(order.id, "reject")}>
                        <XCircle className="mr-1 h-3.5 w-3.5" /> Reject
                      </Button>
                    </>
                  )}
                  <Button size="sm" variant="outline" onClick={() => downloadInvoice(order.id)}>
                    <FileText className="mr-1 h-3.5 w-3.5" /> Invoice
                  </Button>
                </div>
              </div>
            );
          })
        )}
      </section>
    </div>
  );
}

export function SmtpSettingsPanel() {
  const { user } = useAuth();
  const [form, setForm] = useState({
    host: "smtp.gmail.com",
    port: "465",
    user: "",
    pass: "",
    mailFrom: "",
  });
  const [status, setStatus] = useState({ configured: false, verified: false, error: "", passConfigured: false });
  const [testEmail, setTestEmail] = useState(user?.email || "");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [actionError, setActionError] = useState("");

  const loadSmtp = useCallback(async () => {
    try {
      const d = await api("/admin/smtp", { auth: true });
      setForm({
        host: d.host || "smtp.gmail.com",
        port: String(d.port || 465),
        user: d.user || "",
        pass: "",
        mailFrom: d.mailFrom || "",
      });
      setStatus({
        configured: d.configured,
        verified: d.verified,
        error: d.error || "",
        passConfigured: d.passConfigured,
      });
    } catch (err) {
      toast.error(err.message);
    }
  }, []);

  useEffect(() => {
    loadSmtp();
  }, [loadSmtp]);

  const saveSmtp = async (e) => {
    e.preventDefault();
    setSaving(true);
    setActionError("");
    try {
      const res = await api("/admin/smtp", {
        method: "PUT",
        auth: true,
        body: { ...form, port: Number(form.port) },
      });
      toast.success(res.message);
      loadSmtp();
    } catch (err) {
      setActionError(err.message);
      toast.error(err.message);
      loadSmtp();
    } finally {
      setSaving(false);
    }
  };

  const sendTest = async () => {
    setTesting(true);
    setActionError("");
    try {
      const res = await api("/admin/smtp/test", {
        method: "POST",
        auth: true,
        body: { to: testEmail },
      });
      toast.success(res.message);
      loadSmtp();
    } catch (err) {
      setActionError(err.message);
      toast.error(err.message);
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border bg-card p-6 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold">SMTP Email Delivery Settings</h2>
            <p className="text-xs text-muted-foreground">
              Configure Gmail or custom SMTP credentials so login & signup OTPs are emailed directly to users' inboxes.
            </p>
          </div>
          <Badge className={status.verified || status.configured ? "bg-success" : ""} variant={status.verified || status.configured ? "default" : "secondary"}>
            {status.verified ? "SMTP Verified & Active" : status.configured ? "SMTP Configured" : "Dev Mode (Not Configured)"}
          </Badge>
        </div>

        {actionError && (
          <p className="mb-4 rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
            {actionError}
          </p>
        )}

        <form onSubmit={saveSmtp} className="grid gap-4 md:grid-cols-2">
          <div>
            <Label htmlFor="smtp-host">SMTP Host</Label>
            <Input id="smtp-host" placeholder="smtp.gmail.com" value={form.host} onChange={(e) => setForm({ ...form, host: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="smtp-port">SMTP Port</Label>
            <select id="smtp-port" className={`${selectCls} w-full`} value={form.port} onChange={(e) => setForm({ ...form, port: e.target.value })}>
              <option value="465">465 (SSL / TLS)</option>
              <option value="587">587 (STARTTLS)</option>
            </select>
          </div>
          <div>
            <Label htmlFor="smtp-user">SMTP Username / Gmail Address</Label>
            <Input id="smtp-user" type="email" placeholder="yourgmail@gmail.com" value={form.user} onChange={(e) => setForm({ ...form, user: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="smtp-pass">
              Gmail App Password (16 chars){status.passConfigured ? " · saved (leave blank to keep)" : ""}
            </Label>
            <PasswordInput id="smtp-pass" placeholder={status.passConfigured ? "••••••••••••••••" : "xxxx xxxx xxxx xxxx"} value={form.pass} onChange={(e) => setForm({ ...form, pass: e.target.value })} />
          </div>
          <div className="md:col-span-2">
            <Label htmlFor="smtp-from">From Header (Optional)</Label>
            <Input id="smtp-from" placeholder="Vidhyum <yourgmail@gmail.com>" value={form.mailFrom} onChange={(e) => setForm({ ...form, mailFrom: e.target.value })} />
          </div>
          <div className="md:col-span-2 flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={saving}>{saving ? "Verifying & Saving…" : "Save & Verify SMTP"}</Button>
            <p className="text-xs text-muted-foreground">
              For Gmail: enable 2-Step Verification and create an App Password (do not use your regular Gmail login password).
            </p>
          </div>
        </form>
      </div>

      <div className="rounded-2xl border bg-card p-6 shadow-sm">
        <h3 className="mb-2 font-semibold">Send Test Email</h3>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Input type="email" placeholder="recipient@example.com" value={testEmail} onChange={(e) => setTestEmail(e.target.value)} />
          <Button type="button" variant="outline" onClick={sendTest} disabled={testing || !status.configured}>
            <Send className="mr-1.5 h-4 w-4" /> {testing ? "Sending…" : "Send Test Email"}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function PaymentGatewayPanel() {
  const [form, setForm] = useState({
    razorpayKeyId: "",
    razorpayKeySecret: "",
    merchantUpiId: "",
    merchantName: "Vidhyum Industrial Electricals",
  });
  const [status, setStatus] = useState({
    razorpayConfigured: false,
    razorpayMode: "unconfigured",
    razorpaySecretConfigured: false,
  });
  const [saving, setSaving] = useState(false);

  const loadGateway = useCallback(async () => {
    try {
      const d = await api("/admin/payment-gateway", { auth: true });
      setForm({
        razorpayKeyId: d.razorpayKeyId || "",
        razorpayKeySecret: "",
        merchantUpiId: d.merchantUpiId || "",
        merchantName: d.merchantName || "Vidhyum Industrial Electricals",
      });
      setStatus({
        razorpayConfigured: d.razorpayConfigured,
        razorpayMode: d.razorpayMode,
        razorpaySecretConfigured: d.razorpaySecretConfigured,
      });
    } catch (err) {
      toast.error(err.message);
    }
  }, []);

  useEffect(() => {
    loadGateway();
  }, [loadGateway]);

  const saveGateway = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api("/admin/payment-gateway", {
        method: "PUT",
        auth: true,
        body: form,
      });
      toast.success(res.message);
      loadGateway();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border bg-card p-6 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold">Payment Gateway Configuration</h2>
            <p className="text-xs text-muted-foreground">
              Connect real Razorpay API keys (for Cards, UPI, Net Banking, Wallets) and an optional Merchant UPI ID for direct UTR-verified transfers.
            </p>
          </div>
          <Badge variant={status.razorpayConfigured ? "default" : "secondary"} className={status.razorpayConfigured ? "bg-success" : ""}>
            {status.razorpayConfigured
              ? `Razorpay Active (${status.razorpayMode.toUpperCase()})`
              : "Razorpay Not Configured"}
          </Badge>
        </div>

        <form onSubmit={saveGateway} className="grid gap-4 md:grid-cols-2">
          <div>
            <Label htmlFor="rzp-key">Razorpay Key ID</Label>
            <Input
              id="rzp-key"
              placeholder="rzp_test_... or rzp_live_..."
              value={form.razorpayKeyId}
              onChange={(e) => setForm({ ...form, razorpayKeyId: e.target.value })}
            />
          </div>
          <div>
            <Label htmlFor="rzp-secret">
              Razorpay Key Secret{status.razorpaySecretConfigured ? " · saved (leave blank to keep)" : ""}
            </Label>
            <PasswordInput
              id="rzp-secret"
              placeholder={status.razorpaySecretConfigured ? "••••••••••••••••" : "Enter Key Secret"}
              value={form.razorpayKeySecret}
              onChange={(e) => setForm({ ...form, razorpayKeySecret: e.target.value })}
            />
          </div>
          <div>
            <Label htmlFor="m-upi">Direct Merchant UPI ID (Optional)</Label>
            <Input
              id="m-upi"
              placeholder="vidhyum@okicici"
              value={form.merchantUpiId}
              onChange={(e) => setForm({ ...form, merchantUpiId: e.target.value })}
            />
          </div>
          <div>
            <Label htmlFor="m-name">Merchant Display Name</Label>
            <Input
              id="m-name"
              placeholder="Vidhyum Industrial Electricals"
              value={form.merchantName}
              onChange={(e) => setForm({ ...form, merchantName: e.target.value })}
            />
          </div>
          <div className="md:col-span-2 flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={saving}>
              {saving ? "Verifying with Razorpay…" : "Save & Verify Payment Gateway"}
            </Button>
            <p className="text-xs text-muted-foreground">
              Get test or live keys from Razorpay Dashboard → Account & Settings → API Keys.
            </p>
          </div>
        </form>
      </div>
    </div>
  );
}
