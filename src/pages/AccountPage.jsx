import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import {
  FileText,
  Heart,
  KeyRound,
  LogOut,
  MapPin,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  ShoppingCart,
  Trash2,
  Truck,
  UserCog,
} from "lucide-react";
import { toast } from "sonner";
import { Header } from "../components/layout/Header";
import { Footer } from "../components/layout/Footer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ProductCard } from "@/components/product/ProductCard";
import { ReturnRequestDialog } from "@/components/orders/ReturnRequestDialog";
import { EmailOtpSteps } from "@/components/auth/EmailOtpSteps";
import { PasswordFields, validatePasswords } from "@/components/auth/PasswordFields";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { FieldError } from "@/components/auth/AuthShell";
import { products } from "@/data/products";
import { useCart } from "@/contexts/CartContext";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import { downloadInvoice } from "@/lib/invoice";

const EMPTY_ADDR = {
  id: null,
  label: "Default Shipping",
  firstName: "",
  lastName: "",
  company: "",
  address: "",
  city: "",
  state: "",
  pinCode: "",
  phone: "",
  isDefault: false,
};

export default function AccountPage() {
  const {
    user,
    loading: authLoading,
    login,
    logout,
    refreshUser,
    updateUser,
    permissions,
  } = useAuth();
  const { wishlist, addMultipleItems } = useCart();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState("profile");
  const [orders, setOrders] = useState([]);
  const [returnsList, setReturnsList] = useState([]);
  const [returnTargetOrder, setReturnTargetOrder] = useState(null);
  const [addresses, setAddresses] = useState([]);
  const [loadingData, setLoadingData] = useState(true);
  const [addrModalOpen, setAddrModalOpen] = useState(false);
  const [addrForm, setAddrForm] = useState(EMPTY_ADDR);
  const [savingAddr, setSavingAddr] = useState(false);

  // Profile editor state
  const [profileName, setProfileName] = useState("");
  const [profilePhone, setProfilePhone] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [showEmailChange, setShowEmailChange] = useState(false);
  const [smtpConfigured, setSmtpConfigured] = useState(undefined);

  // Password change state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwSubmitted, setPwSubmitted] = useState(false);
  const [savingPw, setSavingPw] = useState(false);

  // Delete profile state
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletingProfile, setDeletingProfile] = useState(false);

  const pwErrors = useMemo(
    () => validatePasswords(newPassword, confirmPassword),
    [newPassword, confirmPassword]
  );

  const wishlistProducts = products.filter((p) => wishlist.includes(p.id));

  const accountTabs = useMemo(
    () => [
      { id: "profile", label: "Profile & Security", icon: UserCog },
      { id: "orders", label: "My Orders", icon: Package },
      { id: "returns", label: "Returns & Refunds", icon: RotateCcw },
      { id: "addresses", label: "Addresses", icon: MapPin },
      { id: "invoices", label: "Invoices", icon: FileText },
      { id: "wishlist", label: "Wishlist", icon: Heart },
      { id: "reorder", label: "Reorder", icon: RotateCcw },
    ],
    []
  );

  const loadAccountData = useCallback(async () => {
    setLoadingData(true);
    try {
      const [ordersRes, addrRes, retRes] = await Promise.all([
        api("/orders", { auth: true }),
        api("/account/addresses", { auth: true }),
        api("/returns", { auth: true }).catch(() => ({ returns: [] })),
      ]);
      setOrders(ordersRes.orders || []);
      setAddresses(addrRes.addresses || []);
      setReturnsList(retRes.returns || []);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
    api("/health")
      .then((h) => setSmtpConfigured(Boolean(h.smtpConfigured)))
      .catch(() => {});
  }, [refreshUser]);

  const userId = user?.id;
  const userName = user?.name || "";
  const userPhone = user?.phone || "";

  useEffect(() => {
    if (userId) {
      setProfileName(userName);
      setProfilePhone(userPhone);
      loadAccountData();
    }
  }, [userId, userName, userPhone, loadAccountData]);

  if (authLoading) return null;
  if (!user) return <Navigate to="/login" state={{ from: "/account" }} replace />;

  const saveProfile = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await api("/account/profile", {
        method: "PATCH",
        auth: true,
        body: { name: profileName, phone: profilePhone },
      });
      updateUser(res.user);
      toast.success("Profile updated.");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleEmailVerified = async (verificationToken) => {
    const res = await api("/account/email", {
      method: "PATCH",
      auth: true,
      body: { verificationToken },
    });
    login(res);
    setShowEmailChange(false);
    toast.success(`Email updated to ${res.user.email}.`);
  };

  const savePassword = async (e) => {
    e.preventDefault();
    setPwSubmitted(true);
    if (!currentPassword) return toast.error("Enter your current password.");
    if (Object.keys(pwErrors).length > 0) return;
    setSavingPw(true);
    try {
      const res = await api("/account/password", {
        method: "PATCH",
        auth: true,
        body: { currentPassword, newPassword, confirmPassword },
      });
      toast.success(res.message);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPwSubmitted(false);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSavingPw(false);
    }
  };

  const handleDeleteProfile = async (e) => {
    e.preventDefault();
    if (deleteConfirmText.trim().toUpperCase() !== "DELETE") {
      return toast.error("Type DELETE to confirm account deletion.");
    }
    setDeletingProfile(true);
    try {
      const res = await api("/account/profile", { method: "DELETE", auth: true });
      toast.success(res.message || "Account deleted.");
      setDeleteModalOpen(false);
      logout();
      navigate("/", { replace: true });
    } catch (err) {
      toast.error(err.message);
    } finally {
      setDeletingProfile(false);
    }
  };

  const handleReorder = (order) => {
    const entries = [];
    for (const item of order.items) {
      const itemSku = String(item.sku || "").trim().toUpperCase();
      const prod = products.find(
        (p) =>
          p.id === item.productId ||
          (itemSku && String(p.sku || "").trim().toUpperCase() === itemSku)
      );
      if (prod) entries.push({ product: prod, quantity: item.quantity });
    }
    if (entries.length === 0) {
      return toast.error("Products from this order are no longer in the catalog.");
    }
    addMultipleItems(entries);
    toast.success(`Added ${entries.length} item(s) to cart.`);
    navigate("/cart");
  };

  const handleInvoice = async (orderId) => {
    try {
      await downloadInvoice(orderId);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const openNewAddress = () => {
    const parts = (user.name || "").trim().split(/\s+/);
    setAddrForm({
      ...EMPTY_ADDR,
      firstName: parts[0] || "",
      lastName: parts.slice(1).join(" ") || "",
      phone: user.phone || "",
      isDefault: addresses.length === 0,
    });
    setAddrModalOpen(true);
  };

  const openEditAddress = (addr) => {
    setAddrForm({
      id: addr.id,
      label: addr.label || "Shipping",
      firstName: addr.firstName,
      lastName: addr.lastName,
      company: addr.company || "",
      address: addr.address,
      city: addr.city,
      state: addr.state,
      pinCode: addr.pinCode,
      phone: addr.phone,
      isDefault: Boolean(addr.isDefault),
    });
    setAddrModalOpen(true);
  };

  const saveAddressForm = async (e) => {
    e.preventDefault();
    setSavingAddr(true);
    try {
      if (addrForm.id) {
        await api(`/account/addresses/${addrForm.id}`, {
          method: "PUT",
          auth: true,
          body: addrForm,
        });
        toast.success("Address updated.");
      } else {
        await api("/account/addresses", {
          method: "POST",
          auth: true,
          body: addrForm,
        });
        toast.success("Address added.");
      }
      setAddrModalOpen(false);
      loadAccountData();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSavingAddr(false);
    }
  };

  const deleteAddress = async (id) => {
    try {
      await api(`/account/addresses/${id}`, { method: "DELETE", auth: true });
      toast.success("Address deleted.");
      loadAccountData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="min-h-screen">
      <Header />
      <div className="container mx-auto px-4 py-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-card p-5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold">My Account</h1>
              <Badge variant={user.role !== "buyer" ? "default" : "outline"} className="capitalize">
                {user.roleLabel || (user.role === "staff" ? `Staff (${user.staffRole})` : user.role.replace("_", " "))}
              </Badge>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {user.name} · {user.email} {user.phone ? `· ${user.phone}` : ""}
            </p>
            <div className="mt-2 flex flex-wrap gap-1">
              {permissions.map((perm) => (
                <span key={perm} className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                  {perm}
                </span>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                logout();
                toast.success("Signed out.");
                navigate("/login", { replace: true });
              }}
            >
              <LogOut className="mr-1.5 h-4 w-4" /> Logout
            </Button>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-4">
          {/* Sidebar */}
          <aside className="space-y-4">
            <div className="space-y-1">
              <p className="px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Account</p>
              {accountTabs.map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm transition-colors ${
                    activeTab === tab.id ? "bg-primary text-primary-foreground" : "hover:bg-muted"
                  }`}
                >
                  <tab.icon className="h-4 w-4" /> {tab.label}
                </button>
              ))}
            </div>
          </aside>

          {/* Content */}
          <div className="lg:col-span-3 space-y-6">
            {activeTab === "profile" && (
              <div className="space-y-6">
                {/* Basic Details */}
                <form onSubmit={saveProfile} className="space-y-4 rounded-xl border bg-card p-6">
                  <h2 className="text-lg font-semibold">Profile Details</h2>
                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="prof-name">Full Name</Label>
                      <Input id="prof-name" required value={profileName} onChange={(e) => setProfileName(e.target.value)} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="prof-phone">Phone Number</Label>
                      <Input id="prof-phone" required type="tel" value={profilePhone} onChange={(e) => setProfilePhone(e.target.value)} />
                    </div>
                  </div>
                  <Button type="submit" disabled={savingProfile}>
                    {savingProfile ? "Saving…" : "Save Profile Changes"}
                  </Button>
                </form>

                {/* Email Change with OTP */}
                <div className="space-y-4 rounded-xl border bg-card p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-lg font-semibold">Email Address</h2>
                      <p className="text-sm text-muted-foreground">Current email: <span className="font-medium text-foreground">{user.email}</span></p>
                    </div>
                    <Button type="button" variant="outline" size="sm" onClick={() => setShowEmailChange((v) => !v)}>
                      {showEmailChange ? "Cancel" : "Change Email"}
                    </Button>
                  </div>
                  {showEmailChange && (
                    <div className="border-t pt-4 max-w-md">
                      <p className="mb-3 text-xs text-muted-foreground">
                        Verify your new email address with a 6-digit OTP before updating.
                      </p>
                      <EmailOtpSteps
                        purpose="change_email"
                        sendLabel="Send Verification OTP"
                        verifyLabel="Verify & Update Email"
                        smtpConfigured={smtpConfigured}
                        onVerified={handleEmailVerified}
                      />
                    </div>
                  )}
                </div>

                {/* Change Password */}
                <form onSubmit={savePassword} className="space-y-4 rounded-xl border bg-card p-6">
                  <div className="flex items-center gap-2">
                    <KeyRound className="h-4 w-4 text-muted-foreground" />
                    <h2 className="text-lg font-semibold">Change Password</h2>
                  </div>
                  <div className="max-w-md space-y-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="curr-pw">Current Password</Label>
                      <PasswordInput
                        id="curr-pw"
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        placeholder="Enter current password"
                      />
                      {pwSubmitted && !currentPassword && <FieldError>Current password is required.</FieldError>}
                    </div>
                    <PasswordFields
                      label="New password"
                      password={newPassword}
                      setPassword={setNewPassword}
                      confirm={confirmPassword}
                      setConfirm={setConfirmPassword}
                      errors={pwErrors}
                      show={pwSubmitted}
                    />
                    <Button type="submit" disabled={savingPw}>
                      {savingPw ? "Updating…" : "Update Password"}
                    </Button>
                  </div>
                </form>

                {/* Danger Zone: Delete Profile */}
                <div className="space-y-3 rounded-xl border border-destructive/40 bg-destructive/5 p-6">
                  <h2 className="text-lg font-semibold text-destructive">Delete Account</h2>
                  <p className="text-sm text-muted-foreground">
                    Permanently delete your profile and saved addresses. This action cannot be undone.
                  </p>
                  <Button
                    type="button"
                    variant="destructive"
                    onClick={() => {
                      setDeleteConfirmText("");
                      setDeleteModalOpen(true);
                    }}
                  >
                    <Trash2 className="mr-1.5 h-4 w-4" /> Delete Profile / Account
                  </Button>
                </div>
              </div>
            )}

            {activeTab === "orders" && (
              <div className="space-y-4">
                <h2 className="text-lg font-semibold">Order History</h2>
                {loadingData ? (
                  <p className="text-sm text-muted-foreground">Loading orders…</p>
                ) : orders.length === 0 ? (
                  <div className="rounded-lg border bg-card p-8 text-center">
                    <p className="mb-4 text-sm text-muted-foreground">You haven't placed any orders yet.</p>
                    <Link to="/products"><Button>Browse Products</Button></Link>
                  </div>
                ) : (
                  orders.map((order) => {
                    const itemCount = order.items.reduce((s, i) => s + i.quantity, 0);
                    const normalizedStatus = String(order.status || "").toLowerCase().replace(/_/g, " ");
                    const canTrackLive = !["delivered", "cancelled", "payment rejected"].includes(normalizedStatus);
                    return (
                      <div key={order.id} className="flex flex-wrap items-center justify-between gap-4 rounded-lg border bg-card p-4">
                        <div>
                          <Link to={`/order-confirmation/${order.id}`} className="font-mono text-sm font-medium text-accent hover:underline">
                            {order.id}
                          </Link>
                          <p className="text-xs text-muted-foreground">
                            {new Date(order.createdAt).toLocaleDateString("en-IN")} · {itemCount} items · {order.paymentSummary || order.paymentMethod}
                          </p>
                        </div>
                        <Badge
                          variant={order.paymentStatus === "paid" ? "default" : "secondary"}
                          className={order.paymentStatus === "paid" ? "bg-success" : ""}
                        >
                          {order.status}
                        </Badge>
                        <p className="font-bold">₹{order.total.toLocaleString("en-IN")}</p>
                        <div className="flex flex-wrap gap-2">
                          {canTrackLive && (
                            <Link to={`/order-confirmation/${order.id}`}>
                              <Button variant="default" size="sm">
                                <Truck className="mr-1 h-3 w-3" /> Track Live
                              </Button>
                            </Link>
                          )}
                          <Button variant="outline" size="sm" onClick={() => handleInvoice(order.id)}>
                            <FileText className="mr-1 h-3 w-3" /> Invoice
                          </Button>
                          {normalizedStatus === "delivered" && (
                            <Button variant="outline" size="sm" onClick={() => setReturnTargetOrder(order)}>
                              <RotateCcw className="mr-1 h-3 w-3" /> Return / Replace
                            </Button>
                          )}
                          <Button variant="outline" size="sm" onClick={() => handleReorder(order)}>
                            <RotateCcw className="mr-1 h-3 w-3" /> Reorder
                          </Button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {activeTab === "returns" && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-semibold">Returns, Replacements & Refunds</h2>
                    <p className="text-xs text-muted-foreground">
                      Read our <Link to="/returns-policy" className="font-medium text-primary hover:underline">Return & Refund Policy</Link>.
                    </p>
                  </div>
                </div>
                {returnsList.length === 0 ? (
                  <div className="rounded-lg border bg-card p-8 text-center">
                    <p className="text-sm text-muted-foreground">You haven't raised any return or replacement requests yet.</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {returnsList.map((r) => (
                      <div key={r.id} className="space-y-2 rounded-lg border bg-card p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="font-mono text-sm font-bold">{r.rmaNumber}</p>
                            <p className="text-xs text-muted-foreground">
                              Order <span className="font-mono">{r.orderNumber}</span> · {r.requestType.replace(/_/g, " ")} · {r.reason.replace(/_/g, " ")}
                            </p>
                          </div>
                          <Badge variant={r.status === "refunded" || r.status === "completed" || r.status === "approved" ? "default" : r.status === "rejected" || r.status === "cancelled" ? "destructive" : "secondary"}>
                            {r.status.replace(/_/g, " ")}
                          </Badge>
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {(r.items || []).map((it) => `${it.name} × ${it.quantity}`).join(", ")}
                        </div>
                        {(r.refundAmount > 0 || r.creditNoteNumber || r.refundReference) && (
                          <div className="flex flex-wrap gap-3 rounded-md bg-muted/40 p-2 text-xs">
                            {r.refundAmount > 0 && <span>Refund: <strong>₹{Number(r.refundAmount).toLocaleString("en-IN")}</strong></span>}
                            {r.creditNoteNumber && <span>Credit Note: <strong className="font-mono">{r.creditNoteNumber}</strong></span>}
                            {r.refundReference && <span>Ref/UTR: <strong className="font-mono">{r.refundReference}</strong></span>}
                          </div>
                        )}
                        {r.resolutionNote && (
                          <p className="text-xs text-muted-foreground"><strong>Note:</strong> {r.resolutionNote}</p>
                        )}
                        {r.status === "requested" && (
                          <div className="flex justify-end">
                            <Button
                              variant="outline"
                              size="sm"
                              className="text-destructive"
                              onClick={async () => {
                                try {
                                  await api(`/returns/${encodeURIComponent(r.rmaNumber)}/cancel`, { method: "POST", auth: true });
                                  toast.success("Return request cancelled.");
                                  loadAccountData();
                                } catch (err) {
                                  toast.error(err.message);
                                }
                              }}
                            >
                              Cancel Request
                            </Button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === "addresses" && (
              <div>
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="text-lg font-semibold">Saved Addresses</h2>
                  <Button size="sm" onClick={openNewAddress}><Plus className="mr-1 h-4 w-4" /> Add Address</Button>
                </div>
                {loadingData ? (
                  <p className="text-sm text-muted-foreground">Loading addresses…</p>
                ) : addresses.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No saved addresses yet. Add one for faster checkout.</p>
                ) : (
                  <div className="grid gap-4 md:grid-cols-2">
                    {addresses.map((addr) => (
                      <div key={addr.id} className="rounded-lg border bg-card p-6">
                        <div className="flex items-center justify-between">
                          <p className="text-sm font-medium">{addr.label}</p>
                          {addr.isDefault && <Badge variant="secondary">Default</Badge>}
                        </div>
                        <p className="mt-2 text-sm text-muted-foreground">
                          {addr.firstName} {addr.lastName}
                          {addr.company ? ` (${addr.company})` : ""}
                          <br />
                          {addr.address}
                          <br />
                          {addr.city}, {addr.state} {addr.pinCode}
                          <br />
                          Phone: {addr.phone}
                        </p>
                        <div className="mt-3 flex gap-2">
                          <Button variant="outline" size="sm" onClick={() => openEditAddress(addr)}>
                            <Pencil className="mr-1 h-3 w-3" /> Edit
                          </Button>
                          <Button variant="ghost" size="sm" className="text-destructive" onClick={() => deleteAddress(addr.id)}>
                            <Trash2 className="mr-1 h-3 w-3" /> Delete
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === "invoices" && (
              <div>
                <h2 className="mb-4 text-lg font-semibold">Download Invoices</h2>
                {orders.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Invoices will appear here once you place an order.</p>
                ) : (
                  orders.map((order) => (
                    <div key={order.id} className="mb-3 flex items-center justify-between rounded-lg border bg-card p-4">
                      <div>
                        <p className="font-mono text-sm font-medium">INV-{order.id}</p>
                        <p className="text-xs text-muted-foreground">
                          {new Date(order.createdAt).toLocaleDateString("en-IN")} · ₹{order.total.toLocaleString("en-IN")}
                        </p>
                      </div>
                      <Button variant="outline" size="sm" onClick={() => handleInvoice(order.id)}>
                        <FileText className="mr-1 h-3 w-3" /> Download Invoice
                      </Button>
                    </div>
                  ))
                )}
              </div>
            )}

            {activeTab === "wishlist" && (
              <div>
                <h2 className="mb-4 text-lg font-semibold">My Wishlist</h2>
                {wishlistProducts.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Your saved products will appear here. Browse products and click the heart icon to save them.</p>
                ) : (
                  <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
                    {wishlistProducts.map((product) => (
                      <ProductCard key={product.id} product={product} />
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === "reorder" && (
              <div>
                <h2 className="mb-4 text-lg font-semibold">Quick Reorder</h2>
                <p className="mb-4 text-sm text-muted-foreground">Quickly reorder items from your previous orders.</p>
                {orders.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No past orders available to reorder.</p>
                ) : (
                  orders.map((order) => {
                    const itemCount = order.items.reduce((s, i) => s + i.quantity, 0);
                    return (
                      <div key={order.id} className="mb-3 flex items-center justify-between rounded-lg border bg-card p-4">
                        <div>
                          <p className="font-mono text-sm">{order.id}</p>
                          <p className="text-xs text-muted-foreground">{itemCount} items · ₹{order.total.toLocaleString("en-IN")}</p>
                        </div>
                        <Button size="sm" onClick={() => handleReorder(order)}>
                          <ShoppingCart className="mr-1 h-3 w-3" /> Reorder
                        </Button>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <Dialog open={addrModalOpen} onOpenChange={setAddrModalOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{addrForm.id ? "Edit Address" : "Add New Address"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={saveAddressForm} className="grid gap-3 md:grid-cols-2">
            <div className="md:col-span-2">
              <Label>Label</Label>
              <Input required value={addrForm.label} onChange={(e) => setAddrForm({ ...addrForm, label: e.target.value })} placeholder="Factory / Office / Warehouse" />
            </div>
            <div>
              <Label>First Name *</Label>
              <Input required value={addrForm.firstName} onChange={(e) => setAddrForm({ ...addrForm, firstName: e.target.value })} />
            </div>
            <div>
              <Label>Last Name *</Label>
              <Input required value={addrForm.lastName} onChange={(e) => setAddrForm({ ...addrForm, lastName: e.target.value })} />
            </div>
            <div className="md:col-span-2">
              <Label>Company (Optional)</Label>
              <Input value={addrForm.company} onChange={(e) => setAddrForm({ ...addrForm, company: e.target.value })} />
            </div>
            <div className="md:col-span-2">
              <Label>Street Address *</Label>
              <Input required value={addrForm.address} onChange={(e) => setAddrForm({ ...addrForm, address: e.target.value })} />
            </div>
            <div>
              <Label>City *</Label>
              <Input required value={addrForm.city} onChange={(e) => setAddrForm({ ...addrForm, city: e.target.value })} />
            </div>
            <div>
              <Label>State *</Label>
              <Input required value={addrForm.state} onChange={(e) => setAddrForm({ ...addrForm, state: e.target.value })} />
            </div>
            <div>
              <Label>PIN Code *</Label>
              <Input required maxLength={6} value={addrForm.pinCode} onChange={(e) => setAddrForm({ ...addrForm, pinCode: e.target.value.replace(/\D/g, "") })} />
            </div>
            <div>
              <Label>Phone *</Label>
              <Input required value={addrForm.phone} onChange={(e) => setAddrForm({ ...addrForm, phone: e.target.value })} />
            </div>
            <label className="md:col-span-2 flex items-center gap-2 text-sm">
              <input type="checkbox" checked={addrForm.isDefault} onChange={(e) => setAddrForm({ ...addrForm, isDefault: e.target.checked })} />
              Set as default shipping address
            </label>
            <div className="md:col-span-2 flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setAddrModalOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={savingAddr}>{savingAddr ? "Saving…" : "Save Address"}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteModalOpen} onOpenChange={setDeleteModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-destructive">Confirm Account Deletion</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleDeleteProfile} className="space-y-4">
            <p className="text-sm text-muted-foreground">
              This will permanently remove <span className="font-medium text-foreground">{user.email}</span> and your saved addresses. Type <code className="font-mono font-bold">DELETE</code> below to confirm.
            </p>
            <Input
              placeholder="Type DELETE"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setDeleteModalOpen(false)} disabled={deletingProfile}>
                Cancel
              </Button>
              <Button type="submit" variant="destructive" disabled={deletingProfile || deleteConfirmText.trim().toUpperCase() !== "DELETE"}>
                {deletingProfile ? "Deleting…" : "Delete Permanently"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <ReturnRequestDialog
        open={Boolean(returnTargetOrder)}
        onOpenChange={(v) => {
          if (!v) setReturnTargetOrder(null);
        }}
        order={returnTargetOrder}
        onSubmitted={() => {
          setReturnTargetOrder(null);
          setActiveTab("returns");
          loadAccountData();
        }}
      />

      <Footer />
    </div>
  );
}
