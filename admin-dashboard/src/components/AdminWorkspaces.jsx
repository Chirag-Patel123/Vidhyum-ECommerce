import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, Mail, Pencil, Plus, Search, Trash2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";

const inputCls =
  "h-10 w-full rounded-lg border border-[#DFE5EF] bg-white px-3 text-sm text-[#2A3547] outline-none transition focus:border-[#5D87FF] focus:ring-2 focus:ring-[#5D87FF]/20";
const selectCls =
  "h-10 rounded-lg border border-[#DFE5EF] bg-white px-3 text-sm text-[#2A3547] outline-none focus:border-[#5D87FF]";
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : "");

/* ---------------- 1. Users & Roles ---------------- */
export function UsersRolesPanel({ onMutate }) {
  const { user } = useAuth();
  const [data, setData] = useState({
    users: [],
    invites: [],
    staffRoles: [],
    assignableRoles: [],
    roleLabels: {},
  });
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("staff");
  const [inviteStaffRole, setInviteStaffRole] = useState("support");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await api("/admin/users", { auth: true });
      setData(d);
    } catch (err) {
      toast.error(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const assignRole = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api("/admin/users/role", {
        method: "POST",
        auth: true,
        body: { email: inviteEmail, role: inviteRole, staffRole: inviteStaffRole },
      });
      toast.success(r.message);
      setInviteEmail("");
      load();
      onMutate?.();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const updateRole = async (id, role, staffRole) => {
    try {
      await api(`/admin/users/${id}`, {
        method: "PATCH",
        auth: true,
        body: { role, staffRole },
      });
      toast.success("Role updated.");
      load();
      onMutate?.();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const removeInvite = async (email) => {
    try {
      await api(`/admin/invites/${encodeURIComponent(email)}`, { method: "DELETE", auth: true });
      toast.success("Invite removed.");
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-[#E5EAEF] bg-white p-6 shadow-card">
        <h2 className="text-base font-semibold text-[#2A3547]">Assign Role or Invite Team Member</h2>
        <p className="mt-0.5 text-xs text-[#5A6A85]">
          Existing buyers promote immediately; new emails receive an invitation link synced across both frontends.
        </p>

        <form onSubmit={assignRole} className="mt-4 grid gap-3 sm:grid-cols-12">
          <div className="sm:col-span-5">
            <input
              type="email"
              required
              placeholder="teammate@company.com"
              className={inputCls}
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
            />
          </div>
          <div className="sm:col-span-3">
            <select className={`${selectCls} w-full`} value={inviteRole} onChange={(e) => setInviteRole(e.target.value)}>
              {(data.assignableRoles || []).map((r) => (
                <option key={r} value={r}>
                  {data.roleLabels?.[r] || r}
                </option>
              ))}
            </select>
          </div>
          {inviteRole === "staff" && (
            <div className="sm:col-span-2">
              <select
                className={`${selectCls} w-full`}
                value={inviteStaffRole}
                onChange={(e) => setInviteStaffRole(e.target.value)}
              >
                {(data.staffRoles || []).map((sr) => (
                  <option key={sr} value={sr}>
                    {cap(sr)}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className={inviteRole === "staff" ? "sm:col-span-2" : "sm:col-span-4"}>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-[#5D87FF] px-4 text-xs font-semibold text-white transition hover:bg-[#4570EA] disabled:opacity-60"
            >
              <Mail className="h-4 w-4" /> {busy ? "Saving…" : "Assign / Invite"}
            </button>
          </div>
        </form>
      </div>

      <div className="rounded-xl border border-[#E5EAEF] bg-white p-6 shadow-card">
        <h3 className="mb-4 text-base font-semibold text-[#2A3547]">Registered Users ({data.users.length})</h3>
        <div className="divide-y divide-[#E5EAEF]">
          {data.users.map((u) => {
            const isSelf = u.id === user?.id;
            const isSA = u.role === "super_admin";
            return (
              <div key={u.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div>
                  <p className="font-semibold text-[#2A3547]">
                    {u.name} {isSelf && <span className="ml-1 text-xs font-normal text-[#5D87FF]">(you)</span>}
                  </p>
                  <p className="text-xs text-[#5A6A85]">
                    {u.email} {u.phone ? `· ${u.phone}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {isSA ? (
                    <span className="rounded-full bg-[#ECF2FF] px-3 py-1 text-xs font-semibold text-[#5D87FF]">
                      Super Admin
                    </span>
                  ) : (
                    <>
                      <select
                        className={selectCls}
                        value={u.role}
                        onChange={(e) => updateRole(u.id, e.target.value, u.staffRole)}
                      >
                        {(data.assignableRoles || []).map((r) => (
                          <option key={r} value={r}>
                            {data.roleLabels?.[r] || r}
                          </option>
                        ))}
                      </select>
                      {u.role === "staff" && (
                        <select
                          className={selectCls}
                          value={u.staffRole || "support"}
                          onChange={(e) => updateRole(u.id, "staff", e.target.value)}
                        >
                          {(data.staffRoles || []).map((sr) => (
                            <option key={sr} value={sr}>
                              {cap(sr)}
                            </option>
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

        {data.invites.length > 0 && (
          <div className="mt-6 border-t border-[#E5EAEF] pt-4">
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#5A6A85]">Pending Invites</h4>
            <div className="divide-y divide-[#E5EAEF]">
              {data.invites.map((inv) => (
                <div key={inv.email} className="flex items-center justify-between py-2 text-xs">
                  <span className="text-[#2A3547]">
                    <b>{inv.email}</b> · {data.roleLabels?.[inv.role] || inv.role}
                    {inv.staffRole ? ` (${cap(inv.staffRole)})` : ""}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeInvite(inv.email)}
                    className="rounded-md p-1.5 text-[#FA896B] hover:bg-[#FDEDE8]"
                    title="Cancel invite"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------------- 2. Catalog & SKUs ---------------- */
export function CatalogSkuPanel({ onMutate, lowStockOnly = false, onToggleLowStock, onLowStockAlert }) {
  const [products, setProducts] = useState([]);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState(null); // null | formObj
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await api("/products");
      setProducts(d.products || []);
    } catch (err) {
      toast.error(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const { brands, categories } = useMemo(() => {
    const bSet = new Set(["Siemens", "Schneider Electric", "ABB", "L&T", "Eaton", "Phoenix Contact"]);
    const cSet = new Set();
    products.forEach((p) => {
      if (p.brand) bSet.add(p.brand);
      if (p.category) cSet.add(p.category);
    });
    return { brands: Array.from(bSet), categories: Array.from(cSet) };
  }, [products]);

  const openNew = () =>
    setEditing({
      id: null,
      name: "",
      brand: brands[0] || "Siemens",
      category: categories[0] || "contactors",
      sku: "",
      price: "",
      originalPrice: "",
      stockQuantity: "25",
      image: "/products/prod-11.jpg",
      description: "",
    });

  const openEdit = (p) =>
    setEditing({
      id: p.id,
      name: p.name,
      brand: p.brand,
      category: p.category,
      sku: p.sku,
      price: String(p.price),
      originalPrice: p.originalPrice ? String(p.originalPrice) : "",
      stockQuantity: String(p.stockQuantity ?? 0),
      image: p.image || "/products/prod-11.jpg",
      description: p.description || "",
    });

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...editing,
        price: Number(editing.price),
        originalPrice: editing.originalPrice ? Number(editing.originalPrice) : undefined,
        stockQuantity: Number(editing.stockQuantity),
      };
      if (editing.id) {
        await api(`/products/${editing.id}`, { method: "PUT", auth: true, body: payload });
        toast.success("Product updated across both frontends.");
      } else {
        await api("/products", { method: "POST", auth: true, body: payload });
        toast.success("New SKU added to shared catalog.");
      }
      if (payload.stockQuantity <= 10) {
        onLowStockAlert?.(payload.name, payload.stockQuantity);
      }
      setEditing(null);
      load();
      onMutate?.();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id) => {
    try {
      await api(`/products/${id}`, { method: "DELETE", auth: true });
      toast.success("Product deleted.");
      load();
      onMutate?.();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const filtered = products.filter((p) => {
    if (lowStockOnly && Number(p.stockQuantity || 0) > 10) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q) ||
      p.brand.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q)
    );
  });

  const lowStockTotal = products.filter((p) => Number(p.stockQuantity || 0) <= 10).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5EAEF] bg-white p-4 shadow-card">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
          <div className="relative w-full max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5A6A85]" />
            <input
              type="text"
              placeholder="Search SKUs by name, code, brand, category..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className={`${inputCls} pl-9`}
            />
          </div>
          <button
            type="button"
            onClick={() => onToggleLowStock?.(!lowStockOnly)}
            className={`inline-flex h-10 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition ${
              lowStockOnly
                ? "border-[#FFAE1F] bg-[#FEF5E5] text-[#B45309]"
                : "border-[#DFE5EF] bg-white text-[#5A6A85] hover:bg-[#FEF5E5] hover:text-[#B45309]"
            }`}
          >
            {lowStockOnly ? `Low Stock Only (${lowStockTotal}) · Clear` : `Low Stock ≤ 10 (${lowStockTotal})`}
          </button>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#5D87FF] px-4 text-xs font-semibold text-white transition hover:bg-[#4570EA]"
        >
          <Plus className="h-4 w-4" /> Add Product / SKU
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-[#E5EAEF] bg-white p-8 text-center text-sm text-[#5A6A85] shadow-card">
          {lowStockOnly ? "No low-stock SKUs (≤ 10 qty) right now." : "No products match your search."}
        </div>
      ) : (
        <div className="divide-y divide-[#E5EAEF] rounded-xl border border-[#E5EAEF] bg-white shadow-card">
          {filtered.map((p) => {
            const qty = Number(p.stockQuantity || 0);
            const stockClass =
              qty <= 0
                ? "text-[#FA896B] font-semibold"
                : qty <= 10
                ? "text-[#D97706] font-semibold"
                : "text-[#13DEB9] font-medium";
            return (
              <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-sm">
                <div className="flex min-w-0 items-center gap-3">
                  <img src={p.image} alt={p.name} className="h-11 w-11 rounded-lg border border-[#E5EAEF] object-cover" />
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[#2A3547]">{p.name}</p>
                    <p className="text-xs text-[#5A6A85]">
                      <span className="font-mono">{p.sku}</span> · {p.brand} · {p.category}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <p className="font-bold text-[#2A3547]">₹{Number(p.price).toLocaleString("en-IN")}</p>
                    <p className={`text-xs ${stockClass}`}>
                      Stock: {qty}{qty <= 10 && qty > 0 ? " (Low)" : qty <= 0 ? " (Out)" : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openEdit(p)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#DFE5EF] px-3 py-1.5 text-xs font-semibold text-[#2A3547] hover:bg-[#ECF2FF] hover:text-[#5D87FF]"
                  >
                    <Pencil className="h-3.5 w-3.5" /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(p.id)}
                    className="rounded-lg p-1.5 text-[#FA896B] hover:bg-[#FDEDE8]"
                    title="Delete product"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="mb-4 text-base font-bold text-[#2A3547]">
              {editing.id ? "Edit Product / SKU" : "Add New Product / SKU"}
            </h3>
            <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold">Product Name *</label>
                <input
                  required
                  className={inputCls}
                  value={editing.name}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Brand *</label>
                <select
                  className={`${selectCls} w-full`}
                  value={editing.brand}
                  onChange={(e) => setEditing({ ...editing, brand: e.target.value })}
                >
                  {brands.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Category *</label>
                <select
                  className={`${selectCls} w-full`}
                  value={editing.category}
                  onChange={(e) => setEditing({ ...editing, category: e.target.value })}
                >
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">SKU *</label>
                <input
                  required
                  className={inputCls}
                  value={editing.sku}
                  onChange={(e) => setEditing({ ...editing, sku: e.target.value.toUpperCase() })}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Stock Quantity *</label>
                <input
                  required
                  type="number"
                  min={0}
                  className={inputCls}
                  value={editing.stockQuantity}
                  onChange={(e) => setEditing({ ...editing, stockQuantity: e.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Price (₹) *</label>
                <input
                  required
                  type="number"
                  min={1}
                  className={inputCls}
                  value={editing.price}
                  onChange={(e) => setEditing({ ...editing, price: e.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Original Price (₹)</label>
                <input
                  type="number"
                  min={0}
                  className={inputCls}
                  value={editing.originalPrice}
                  onChange={(e) => setEditing({ ...editing, originalPrice: e.target.value })}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold">Image Path / URL</label>
                <input
                  className={inputCls}
                  value={editing.image}
                  onChange={(e) => setEditing({ ...editing, image: e.target.value })}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold">Description</label>
                <textarea
                  rows={2}
                  className="w-full rounded-lg border border-[#DFE5EF] p-3 text-sm outline-none focus:border-[#5D87FF]"
                  value={editing.description}
                  onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                />
              </div>
              <div className="mt-2 flex justify-end gap-2 sm:col-span-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="rounded-lg border border-[#DFE5EF] px-4 py-2 text-xs font-semibold text-[#5A6A85]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-[#5D87FF] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4570EA]"
                >
                  {saving ? "Saving…" : editing.id ? "Update SKU" : "Create SKU"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- 3. Orders & Fulfillment ---------------- */
export function OrdersFulfillmentPanel({ onMutate }) {
  const [data, setData] = useState({ orders: [], statuses: [] });

  const load = useCallback(async () => {
    try {
      const d = await api("/admin/orders", { auth: true });
      setData(d);
    } catch (err) {
      toast.error(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const updateStatus = async (orderId, status) => {
    try {
      await api(`/admin/orders/${orderId}/status`, { method: "PATCH", auth: true, body: { status } });
      toast.success(`Order ${orderId} updated to ${status}.`);
      load();
      onMutate?.();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const verifyOrderPayment = async (orderId, action) => {
    try {
      await api(`/admin/orders/${orderId}/payment`, { method: "PATCH", auth: true, body: { action } });
      toast.success(action === "approve" ? `Payment approved for ${orderId}.` : `Order ${orderId} rejected / cancelled.`);
      load();
      onMutate?.();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="rounded-xl border border-[#E5EAEF] bg-white p-6 shadow-card">
      <h2 className="mb-4 text-base font-semibold text-[#2A3547]">Order Fulfillment ({data.orders.length})</h2>
      {data.orders.length === 0 ? (
        <p className="py-6 text-sm text-[#5A6A85]">No customer orders yet.</p>
      ) : (
        <div className="divide-y divide-[#E5EAEF]">
          {data.orders.map((order) => {
            const isRejected = ["Payment Rejected", "Cancelled"].includes(order.status);
            const needsVerification =
              !isRejected && ["cod_pending", "pending_verification", "po_pending"].includes(order.paymentStatus);
            const payBadgeCls =
              order.paymentStatus === "paid"
                ? "bg-[#E6FFFA] text-[#0F9D85]"
                : order.paymentStatus === "rejected"
                ? "bg-[#FDEDE8] text-[#FA896B]"
                : needsVerification
                ? "bg-[#FEF5E5] text-[#B45309]"
                : "bg-[#ECF2FF] text-[#5D87FF]";
            return (
              <div key={order.id} className="flex flex-wrap items-center justify-between gap-4 py-4 text-sm">
                <div>
                  <p className="font-mono font-semibold text-[#2A3547]">{order.id}</p>
                  <p className="text-xs text-[#5A6A85]">
                    {order.userName} ({order.userEmail}) · {order.items.length} item(s) · ₹{order.total.toLocaleString("en-IN")}
                  </p>
                  <p className="text-xs text-[#5A6A85]">
                    Ship to: {order.shipping.city}, {order.shipping.state} ({order.shipping.pinCode})
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${payBadgeCls}`}>
                    Pay: {order.paymentStatus}
                  </span>
                  {needsVerification && (
                    <>
                      <button
                        type="button"
                        onClick={() => verifyOrderPayment(order.id, "approve")}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#13DEB9] px-2.5 py-1.5 text-xs font-semibold text-white hover:opacity-90"
                        title="Confirm customer has paid"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Approve Paid
                      </button>
                      <button
                        type="button"
                        onClick={() => verifyOrderPayment(order.id, "reject")}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#FDEDE8] px-2.5 py-1.5 text-xs font-semibold text-[#FA896B] hover:bg-[#FA896B] hover:text-white"
                        title="Reject / cancel unpaid order"
                      >
                        <XCircle className="h-3.5 w-3.5" /> Reject
                      </button>
                    </>
                  )}
                  <select
                    className={selectCls}
                    value={order.status}
                    onChange={(e) => updateStatus(order.id, e.target.value)}
                  >
                    {(data.statuses || []).map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ---------------- 4. Finance & Payment Verification ---------------- */
export function FinanceVerificationPanel({ onMutate }) {
  const [data, setData] = useState({
    orders: [],
    summary: { totalPaidRevenue: 0, pendingVerificationCount: 0, pendingPoCount: 0, pendingCodCount: 0, capturedCount: 0 },
  });

  const load = useCallback(async () => {
    try {
      const d = await api("/admin/finance", { auth: true });
      setData(d);
    } catch (err) {
      toast.error(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const verifyPayment = async (orderId, action) => {
    try {
      await api(`/admin/orders/${orderId}/payment`, { method: "PATCH", auth: true, body: { action } });
      toast.success(action === "approve" ? `Payment approved for ${orderId}.` : `Payment rejected for ${orderId}.`);
      load();
      onMutate?.();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {[
          { label: "Verified Paid Revenue", val: `₹${Number(data.summary.totalPaidRevenue || 0).toLocaleString("en-IN")}` },
          { label: "Captured Transactions", val: data.summary.capturedCount },
          { label: "Pending COD Orders", val: data.summary.pendingCodCount || 0 },
          { label: "Pending Bank / UPI UTRs", val: data.summary.pendingVerificationCount },
          { label: "Pending Purchase Orders", val: data.summary.pendingPoCount },
        ].map((card) => (
          <div key={card.label} className="min-w-0 rounded-xl border border-[#E5EAEF] bg-white p-5 shadow-card">
            <p className="text-xs font-medium text-[#5A6A85]">{card.label}</p>
            <p className="mt-1.5 text-2xl font-bold text-[#2A3547]">{card.val}</p>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-[#E5EAEF] bg-white p-6 shadow-card">
        <h3 className="mb-4 text-base font-semibold text-[#2A3547]">Payment, COD & UTR Verification Queue</h3>
        {data.orders.length === 0 ? (
          <p className="text-sm text-[#5A6A85]">No orders recorded yet.</p>
        ) : (
          <div className="divide-y divide-[#E5EAEF]">
            {data.orders.map((order) => {
              const isRejected = ["Payment Rejected", "Cancelled"].includes(order.status);
              const needsApproval =
                !isRejected && ["pending_verification", "po_pending", "cod_pending"].includes(order.paymentStatus);
              const badgeCls =
                order.paymentStatus === "paid"
                  ? "bg-[#E6FFFA] text-[#0F9D85]"
                  : order.paymentStatus === "rejected"
                  ? "bg-[#FDEDE8] text-[#FA896B]"
                  : needsApproval
                  ? "bg-[#FEF5E5] text-[#B45309]"
                  : "bg-[#ECF2FF] text-[#5D87FF]";
              return (
                <div key={order.id} className="flex flex-wrap items-center justify-between gap-4 py-4 text-sm">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold text-[#2A3547]">{order.id}</span>
                      <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badgeCls}`}>
                        {order.status}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[#5A6A85]">
                      {order.userName} · ₹{order.total.toLocaleString("en-IN")} · {order.paymentSummary || order.paymentMethod}
                    </p>
                  </div>
                  {needsApproval && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => verifyPayment(order.id, "approve")}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#13DEB9] px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Approve & Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => verifyPayment(order.id, "reject")}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#FDEDE8] px-3 py-1.5 text-xs font-semibold text-[#FA896B] hover:bg-[#FA896B] hover:text-white"
                      >
                        <XCircle className="h-3.5 w-3.5" /> Reject
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
