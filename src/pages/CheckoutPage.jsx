import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Banknote,
  Building2,
  CheckCircle2,
  ExternalLink,
  Lock,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { toast } from "sonner";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { FieldError } from "@/components/auth/AuthShell";
import { useCart } from "@/contexts/CartContext";
import { CouponBox } from "@/components/cart/CouponBox";
import { loadProducts } from "@/data/products";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";

const EMPTY_ADDRESS = {
  firstName: "",
  lastName: "",
  company: "",
  address: "",
  city: "",
  state: "",
  pinCode: "",
  phone: "",
};

function validateAddress(addr) {
  const errs = {};
  if (!addr.firstName.trim()) errs.firstName = "First name is required.";
  if (!addr.lastName.trim()) errs.lastName = "Last name is required.";
  if (addr.address.trim().length < 5) errs.address = "Enter a complete street address.";
  if (!addr.city.trim()) errs.city = "City is required.";
  if (!addr.state.trim()) errs.state = "State is required.";
  if (!/^\d{6}$/.test(addr.pinCode.trim())) errs.pinCode = "Enter a valid 6-digit PIN code.";
  if (!/^\+?\d{10,15}$/.test(addr.phone.replace(/[\s-]/g, ""))) {
    errs.phone = "Enter a valid phone number (10–15 digits).";
  }
  return errs;
}

function loadRazorpayScript() {
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

const CHECKOUT_DRAFT_KEY = "vidhyum-checkout-draft";

function loadCheckoutDraft() {
  try {
    const raw = sessionStorage.getItem(CHECKOUT_DRAFT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export default function CheckoutPage() {
  const { items, subtotal, discountAmount, appliedCoupon, setAppliedCoupon, removeCoupon, clearCart } = useCart();
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const completedRef = useRef(false);
  const draftRef = useRef(loadCheckoutDraft());

  const [step, setStep] = useState(() => draftRef.current?.step || 1);
  const [shipping, setShipping] = useState(() => draftRef.current?.shipping || EMPTY_ADDRESS);
  const [saveAddress, setSaveAddress] = useState(() => draftRef.current?.saveAddress ?? false);
  const [savedAddresses, setSavedAddresses] = useState([]);
  const [sameAsShipping, setSameAsShipping] = useState(() => draftRef.current?.sameAsShipping ?? true);
  const [billing, setBilling] = useState(() => draftRef.current?.billing || EMPTY_ADDRESS);
  const [gstin, setGstin] = useState(() => draftRef.current?.gstin || "");
  const [errors, setErrors] = useState({});

  const [paymentConfig, setPaymentConfig] = useState({
    razorpayConfigured: false,
    razorpayMode: "unconfigured",
    merchantUpiId: "",
    merchantName: "Vidhyum Industrial Electricals",
    codMaxAmount: 50000,
    bankDetails: {
      beneficiary: "Vidhyum Industrial Electricals Pvt. Ltd.",
      bankName: "HDFC Bank",
      accountNumber: "50200048291034",
      ifsc: "HDFC0000421",
      branch: "Pune Industrial Estate",
    },
  });

  const [paymentMethod, setPaymentMethod] = useState(() => draftRef.current?.paymentMethod || "bank-transfer");
  const [upiUtr, setUpiUtr] = useState("");
  const [bankTransfer, setBankTransfer] = useState({
    utr: "",
    transferDate: new Date().toISOString().slice(0, 10),
  });
  const [purchaseOrder, setPurchaseOrder] = useState({
    poNumber: "",
    companyName: "",
    paymentTerms: "Net 30",
  });

  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState("");
  const [pendingRazorpay, setPendingRazorpay] = useState(null);

  const shippingFee = subtotal > 5000 ? 0 : 250;
  const total = Math.max(0, subtotal - discountAmount + shippingFee);

  useEffect(() => {
    if (items.length === 0 && !completedRef.current) {
      navigate("/cart");
    }
  }, [items.length, navigate]);

  useEffect(() => {
    if (completedRef.current) return;
    try {
      sessionStorage.setItem(
        CHECKOUT_DRAFT_KEY,
        JSON.stringify({ step, shipping, billing, sameAsShipping, gstin, saveAddress, paymentMethod })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [step, shipping, billing, sameAsShipping, gstin, saveAddress, paymentMethod]);

  useEffect(() => {
    api("/payments/config")
      .then((cfg) => {
        setPaymentConfig((prev) => ({ ...prev, ...cfg }));
        if (draftRef.current?.paymentMethod) return;
        if (cfg.razorpayConfigured) setPaymentMethod("razorpay");
        else if (cfg.merchantUpiId) setPaymentMethod("upi");
        else if (total <= (cfg.codMaxAmount || 50000)) setPaymentMethod("cod");
        else setPaymentMethod("bank-transfer");
      })
      .catch(() => {});
  }, [total]);

  useEffect(() => {
    if (!user) return;
    const parts = (user.name || "").trim().split(/\s+/);
    setShipping((prev) => ({
      ...prev,
      firstName: prev.firstName || parts[0] || "",
      lastName: prev.lastName || parts.slice(1).join(" ") || "",
      phone: prev.phone || user.phone || "",
    }));
    api("/account/addresses", { auth: true })
      .then(({ addresses }) => {
        setSavedAddresses(addresses || []);
        if (draftRef.current?.shipping?.address) return;
        const def = addresses?.find((a) => a.isDefault) || addresses?.[0];
        if (def) {
          setShipping({
            firstName: def.firstName,
            lastName: def.lastName,
            company: def.company || "",
            address: def.address,
            city: def.city,
            state: def.state,
            pinCode: def.pinCode,
            phone: def.phone,
          });
        }
      })
      .catch(() => {});
  }, [user]);

  if (items.length === 0 && !completedRef.current) return null;

  const finalizeSuccess = (orderId) => {
    completedRef.current = true;
    try {
      sessionStorage.removeItem(CHECKOUT_DRAFT_KEY);
    } catch {
      // ignore
    }
    clearCart();
    loadProducts(true);
    navigate(`/order-confirmation/${orderId}`);
  };

  const handleContinueToBilling = () => {
    const errs = validateAddress(shipping);
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;
    if (!purchaseOrder.companyName && shipping.company) {
      setPurchaseOrder((p) => ({ ...p, companyName: shipping.company }));
    }
    setStep(2);
  };

  const handleContinueToPayment = () => {
    const errs = {};
    if (!sameAsShipping) {
      Object.assign(errs, validateAddress(billing));
    }
    const cleanGstin = gstin.trim().toUpperCase();
    if (cleanGstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(cleanGstin)) {
      errs.gstin = "Enter a valid 15-character GSTIN (e.g. 27AABCV1234F1Z5).";
    }
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;
    setStep(3);
  };

  const validatePaymentInputs = () => {
    const errs = {};
    if (paymentMethod === "razorpay" && !paymentConfig.razorpayConfigured) {
      errs.razorpay = "Razorpay API keys must be configured by Super Admin in My Account → Payment Gateway.";
    } else if (paymentMethod === "upi") {
      if (!paymentConfig.merchantUpiId) {
        errs.upiUtr = "Merchant UPI ID is not configured yet.";
      } else if (!/^[A-Z0-9]{10,24}$/i.test(upiUtr.trim())) {
        errs.upiUtr = "Enter the 12-digit UPI Transaction / UTR Reference ID after paying.";
      }
    } else if (paymentMethod === "bank-transfer") {
      if (!/^[A-Z0-9]{10,24}$/i.test(bankTransfer.utr.trim())) {
        errs.utr = "Enter a valid 10–24 character UTR / Transaction Reference.";
      }
    } else if (paymentMethod === "purchase-order") {
      if (purchaseOrder.poNumber.trim().length < 3) errs.poNumber = "Enter your PO number.";
      if (purchaseOrder.companyName.trim().length < 2) errs.companyName = "Enter your company name.";
    } else if (paymentMethod === "cod" && total > paymentConfig.codMaxAmount) {
      errs.cod = `Cash on Delivery is available up to ₹${paymentConfig.codMaxAmount.toLocaleString("en-IN")}.`;
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const openRazorpayCheckout = async (order, session) => {
    const loaded = await loadRazorpayScript();
    if (!loaded) {
      throw new Error("Could not load Razorpay Checkout script (checkout.razorpay.com). Check your internet connection.");
    }
    await new Promise((resolve, reject) => {
      const rzp = new window.Razorpay({
        key: session.keyId,
        amount: session.amount,
        currency: session.currency,
        name: paymentConfig.merchantName || "Vidhyum",
        description: `Order ${order.id}`,
        order_id: session.razorpayOrderId,
        prefill: {
          name: `${shipping.firstName} ${shipping.lastName}`.trim(),
          email: user.email,
          contact: shipping.phone,
        },
        handler: async (response) => {
          try {
            await api(`/orders/${order.id}/pay`, {
              method: "POST",
              auth: true,
              body: response,
            });
            resolve();
          } catch (err) {
            reject(err);
          }
        },
        modal: {
          ondismiss: () => reject(new Error("Razorpay checkout closed before completing payment.")),
        },
      });
      rzp.open();
    });
    toast.success("Payment verified with Razorpay and order confirmed!");
    finalizeSuccess(order.id);
  };

  const handlePlaceOrder = async () => {
    setServerError("");
    if (!validatePaymentInputs()) return;
    setBusy(true);
    try {
      let order = pendingRazorpay?.order;
      let session = pendingRazorpay?.paymentSession;

      if (!order || paymentMethod !== "razorpay") {
        const paymentDetails =
          paymentMethod === "upi"
            ? { utr: upiUtr }
            : paymentMethod === "bank-transfer"
            ? bankTransfer
            : paymentMethod === "purchase-order"
            ? purchaseOrder
            : undefined;

        const created = await api("/orders", {
          method: "POST",
          auth: true,
          body: {
            items: items.map(({ product, quantity }) => ({ productId: product.sku || product.id, quantity })),
            couponCode: appliedCoupon?.code || "",
            shipping,
            billing: { ...(sameAsShipping ? shipping : billing), sameAsShipping, gstin: gstin.trim() },
            paymentMethod,
            paymentDetails,
            saveAddress,
          },
        });
        order = created.order;
        session = created.paymentSession;
        if (paymentMethod === "razorpay") setPendingRazorpay(created);
      }

      if (paymentMethod === "razorpay") {
        await openRazorpayCheckout(order, session);
        return;
      }

      toast.success(
        paymentMethod === "cod"
          ? "Order confirmed! Pay on delivery."
          : "Order submitted! Awaiting payment/PO verification."
      );
      finalizeSuccess(order.id);
    } catch (err) {
      setServerError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const upiDeepLink = paymentConfig.merchantUpiId
    ? `upi://pay?pa=${encodeURIComponent(paymentConfig.merchantUpiId)}&pn=${encodeURIComponent(
        paymentConfig.merchantName || "Vidhyum"
      )}&am=${total.toFixed(2)}&cu=INR&tn=${encodeURIComponent("Vidhyum Order")}`
    : "";

  return (
    <div className="min-h-screen">
      <Header />
      <div className="container mx-auto px-4 py-6">
        <h1 className="mb-6 text-2xl font-bold">Checkout</h1>

        {authLoading ? (
          <div className="rounded-lg border bg-card p-8 text-center text-sm text-muted-foreground">
            Checking your session…
          </div>
        ) : !user ? (
          <div className="mx-auto max-w-lg rounded-2xl border bg-card p-8 text-center shadow-sm">
            <Lock className="mx-auto mb-3 h-10 w-10 text-primary" />
            <h2 className="mb-2 text-xl font-bold">Sign in to complete your order</h2>
            <p className="mb-6 text-sm text-muted-foreground">
              Verify your email with a one-time code so we can link your order, invoice, and payment receipt to your account. Your cart items are saved.
            </p>
            <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
              <Link to="/login" state={{ from: "/checkout" }}>
                <Button size="lg" className="w-full sm:w-auto">Sign In with Email OTP</Button>
              </Link>
              <Link to="/signup" state={{ from: "/checkout" }}>
                <Button size="lg" variant="outline" className="w-full sm:w-auto">Create Account</Button>
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div className="mb-8 flex items-center justify-center gap-4">
              {["Shipping", "Billing", "Payment"].map((s, i) => (
                <div key={s} className="flex items-center gap-2">
                  <div className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-medium ${step > i + 1 ? "bg-success text-success-foreground" : step === i + 1 ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>
                    {step > i + 1 ? <CheckCircle2 className="h-4 w-4" /> : i + 1}
                  </div>
                  <span className={`text-sm ${step === i + 1 ? "font-medium" : "text-muted-foreground"}`}>{s}</span>
                  {i < 2 && <div className="mx-2 h-px w-8 bg-border" />}
                </div>
              ))}
            </div>

            <div className="grid gap-8 lg:grid-cols-3">
              <div className="lg:col-span-2 space-y-6">
                {step === 1 && (
                  <div className="rounded-lg border bg-card p-6">
                    <h2 className="mb-4 text-lg font-semibold">Shipping Information</h2>

                    {savedAddresses.length > 0 && (
                      <div className="mb-5 space-y-2">
                        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Saved Addresses</p>
                        <div className="grid gap-2 sm:grid-cols-2">
                          {savedAddresses.map((addr) => (
                            <button
                              key={addr.id}
                              type="button"
                              onClick={() =>
                                setShipping({
                                  firstName: addr.firstName,
                                  lastName: addr.lastName,
                                  company: addr.company || "",
                                  address: addr.address,
                                  city: addr.city,
                                  state: addr.state,
                                  pinCode: addr.pinCode,
                                  phone: addr.phone,
                                })
                              }
                              className="rounded-md border p-3 text-left text-xs transition-colors hover:border-primary"
                            >
                              <p className="font-semibold">{addr.label} {addr.isDefault && <span className="text-accent">(Default)</span>}</p>
                              <p className="text-muted-foreground">{addr.firstName} {addr.lastName}, {addr.address}</p>
                              <p className="text-muted-foreground">{addr.city}, {addr.state} {addr.pinCode}</p>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="grid gap-4 md:grid-cols-2">
                      <div>
                        <Label>First Name *</Label>
                        <Input placeholder="First name" value={shipping.firstName} onChange={(e) => setShipping({ ...shipping, firstName: e.target.value })} />
                        <FieldError>{errors.firstName}</FieldError>
                      </div>
                      <div>
                        <Label>Last Name *</Label>
                        <Input placeholder="Last name" value={shipping.lastName} onChange={(e) => setShipping({ ...shipping, lastName: e.target.value })} />
                        <FieldError>{errors.lastName}</FieldError>
                      </div>
                      <div className="md:col-span-2">
                        <Label>Company (Optional)</Label>
                        <Input placeholder="Company name" value={shipping.company} onChange={(e) => setShipping({ ...shipping, company: e.target.value })} />
                      </div>
                      <div className="md:col-span-2">
                        <Label>Street Address *</Label>
                        <Input placeholder="Street address, building, industrial area" value={shipping.address} onChange={(e) => setShipping({ ...shipping, address: e.target.value })} />
                        <FieldError>{errors.address}</FieldError>
                      </div>
                      <div>
                        <Label>City *</Label>
                        <Input placeholder="City" value={shipping.city} onChange={(e) => setShipping({ ...shipping, city: e.target.value })} />
                        <FieldError>{errors.city}</FieldError>
                      </div>
                      <div>
                        <Label>State *</Label>
                        <Input placeholder="State" value={shipping.state} onChange={(e) => setShipping({ ...shipping, state: e.target.value })} />
                        <FieldError>{errors.state}</FieldError>
                      </div>
                      <div>
                        <Label>PIN Code *</Label>
                        <Input placeholder="6-digit PIN code" maxLength={6} value={shipping.pinCode} onChange={(e) => setShipping({ ...shipping, pinCode: e.target.value.replace(/\D/g, "") })} />
                        <FieldError>{errors.pinCode}</FieldError>
                      </div>
                      <div>
                        <Label>Phone *</Label>
                        <Input placeholder="+91 98765 43210" value={shipping.phone} onChange={(e) => setShipping({ ...shipping, phone: e.target.value })} />
                        <FieldError>{errors.phone}</FieldError>
                      </div>
                    </div>

                    <label className="mt-4 flex items-center gap-2 text-sm">
                      <input type="checkbox" checked={saveAddress} onChange={(e) => setSaveAddress(e.target.checked)} className="rounded" />
                      Save this address to my account
                    </label>

                    <Button className="mt-6" onClick={handleContinueToBilling}>Continue to Billing</Button>
                  </div>
                )}

                {step === 2 && (
                  <div className="rounded-lg border bg-card p-6">
                    <h2 className="mb-4 text-lg font-semibold">Billing Information</h2>
                    <label className="mb-4 flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={sameAsShipping}
                        onChange={(e) => {
                          setSameAsShipping(e.target.checked);
                          setErrors({});
                        }}
                        className="rounded"
                      />
                      Same as shipping address
                    </label>

                    {!sameAsShipping && (
                      <div className="mb-4 grid gap-4 md:grid-cols-2">
                        <div>
                          <Label>First Name *</Label>
                          <Input value={billing.firstName} onChange={(e) => setBilling({ ...billing, firstName: e.target.value })} />
                          <FieldError>{errors.firstName}</FieldError>
                        </div>
                        <div>
                          <Label>Last Name *</Label>
                          <Input value={billing.lastName} onChange={(e) => setBilling({ ...billing, lastName: e.target.value })} />
                          <FieldError>{errors.lastName}</FieldError>
                        </div>
                        <div className="md:col-span-2">
                          <Label>Company (Optional)</Label>
                          <Input value={billing.company} onChange={(e) => setBilling({ ...billing, company: e.target.value })} />
                        </div>
                        <div className="md:col-span-2">
                          <Label>Street Address *</Label>
                          <Input value={billing.address} onChange={(e) => setBilling({ ...billing, address: e.target.value })} />
                          <FieldError>{errors.address}</FieldError>
                        </div>
                        <div>
                          <Label>City *</Label>
                          <Input value={billing.city} onChange={(e) => setBilling({ ...billing, city: e.target.value })} />
                          <FieldError>{errors.city}</FieldError>
                        </div>
                        <div>
                          <Label>State *</Label>
                          <Input value={billing.state} onChange={(e) => setBilling({ ...billing, state: e.target.value })} />
                          <FieldError>{errors.state}</FieldError>
                        </div>
                        <div>
                          <Label>PIN Code *</Label>
                          <Input maxLength={6} value={billing.pinCode} onChange={(e) => setBilling({ ...billing, pinCode: e.target.value.replace(/\D/g, "") })} />
                          <FieldError>{errors.pinCode}</FieldError>
                        </div>
                        <div>
                          <Label>Phone *</Label>
                          <Input value={billing.phone} onChange={(e) => setBilling({ ...billing, phone: e.target.value })} />
                          <FieldError>{errors.phone}</FieldError>
                        </div>
                      </div>
                    )}

                    <div className="grid gap-4 md:grid-cols-2">
                      <div className="md:col-span-2">
                        <Label>GSTIN (Optional — for GST tax invoice)</Label>
                        <Input placeholder="e.g. 27AABCV1234F1Z5" maxLength={15} value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} />
                        <FieldError>{errors.gstin}</FieldError>
                      </div>
                    </div>

                    <div className="mt-6 flex gap-3">
                      <Button variant="outline" onClick={() => setStep(1)}>Back</Button>
                      <Button onClick={handleContinueToPayment}>Continue to Payment</Button>
                    </div>
                  </div>
                )}

                {step === 3 && (
                  <div className="rounded-lg border bg-card p-6">
                    <h2 className="mb-4 text-lg font-semibold">Payment Method</h2>
                    <RadioGroup
                      value={paymentMethod}
                      onValueChange={(val) => {
                        setPaymentMethod(val);
                        setErrors({});
                        setServerError("");
                      }}
                      className="space-y-3"
                    >
                      {[
                        {
                          value: "razorpay",
                          label: "Razorpay Online Checkout (Cards, UPI, Net Banking, Wallets)",
                          desc: paymentConfig.razorpayConfigured
                            ? `Official Razorpay Checkout (${paymentConfig.razorpayMode.toUpperCase()} mode) with server signature verification`
                            : "Not configured — Super Admin must add Razorpay API keys in My Account → Payment Gateway",
                          icon: ShieldCheck,
                          disabled: !paymentConfig.razorpayConfigured,
                        },
                        {
                          value: "upi",
                          label: "Direct UPI Transfer (GPay, PhonePe, Paytm, BHIM)",
                          desc: paymentConfig.merchantUpiId
                            ? `Pay directly to ${paymentConfig.merchantUpiId} and submit your 12-digit UPI UTR`
                            : "Not configured — Super Admin can set a Merchant UPI ID in Payment Gateway settings",
                          icon: Smartphone,
                          disabled: !paymentConfig.merchantUpiId,
                        },
                        {
                          value: "bank-transfer",
                          label: "Bank Transfer (NEFT / RTGS / IMPS)",
                          desc: "Transfer to Vidhyum corporate bank account and submit UTR for verification",
                          icon: Building2,
                          disabled: false,
                        },
                        {
                          value: "purchase-order",
                          label: "Purchase Order (B2B Credit)",
                          desc: "Submit company PO for Net 15 / 30 / 45 accountant approval",
                          icon: Building2,
                          disabled: false,
                        },
                        {
                          value: "cod",
                          label: "Cash on Delivery (Pay on Delivery)",
                          desc:
                            total <= paymentConfig.codMaxAmount
                              ? "Pay in cash or UPI upon delivery"
                              : `Available for orders up to ₹${paymentConfig.codMaxAmount.toLocaleString("en-IN")}`,
                          icon: Banknote,
                          disabled: total > paymentConfig.codMaxAmount,
                        },
                      ].map((opt) => (
                        <div
                          key={opt.value}
                          className={`rounded-lg border p-4 transition-colors ${
                            opt.disabled ? "opacity-60 bg-muted/40" : ""
                          } ${paymentMethod === opt.value ? "border-accent bg-accent/5" : ""}`}
                        >
                          <label className={`flex items-center gap-3 ${opt.disabled ? "cursor-not-allowed" : "cursor-pointer"}`}>
                            <RadioGroupItem value={opt.value} disabled={opt.disabled} />
                            <opt.icon className="h-4 w-4 text-muted-foreground" />
                            <div>
                              <p className="text-sm font-medium">{opt.label}</p>
                              <p className="text-xs text-muted-foreground">{opt.desc}</p>
                            </div>
                          </label>

                          {paymentMethod === "upi" && opt.value === "upi" && paymentConfig.merchantUpiId && (
                            <div className="mt-4 space-y-3 border-t pt-4 text-sm">
                              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/60 p-3 text-xs">
                                <div>
                                  <p className="font-semibold">Pay ₹{total.toLocaleString("en-IN")} to Merchant UPI ID:</p>
                                  <p className="mt-0.5 font-mono text-sm font-bold text-foreground">{paymentConfig.merchantUpiId}</p>
                                </div>
                                <a
                                  href={upiDeepLink}
                                  className="inline-flex items-center gap-1 rounded-md border bg-background px-3 py-1.5 font-medium hover:bg-muted"
                                >
                                  Open UPI App <ExternalLink className="h-3.5 w-3.5" />
                                </a>
                              </div>
                              <div>
                                <Label htmlFor="upi-utr">UPI Transaction / UTR Reference ID *</Label>
                                <Input
                                  id="upi-utr"
                                  placeholder="12-digit UTR e.g. 635219847123"
                                  value={upiUtr}
                                  onChange={(e) => setUpiUtr(e.target.value.toUpperCase())}
                                />
                                <FieldError>{errors.upiUtr}</FieldError>
                              </div>
                            </div>
                          )}

                          {paymentMethod === "bank-transfer" && opt.value === "bank-transfer" && (
                            <div className="mt-4 space-y-3 border-t pt-4 text-sm">
                              <div className="rounded-md bg-muted/60 p-3 text-xs space-y-1">
                                <p className="font-semibold">Vidhyum Bank Account Details</p>
                                <p>Beneficiary: {paymentConfig.bankDetails.beneficiary}</p>
                                <p>Bank: {paymentConfig.bankDetails.bankName} ({paymentConfig.bankDetails.branch})</p>
                                <p>Account No: <span className="font-mono font-semibold">{paymentConfig.bankDetails.accountNumber}</span></p>
                                <p>IFSC: <span className="font-mono font-semibold">{paymentConfig.bankDetails.ifsc}</span></p>
                              </div>
                              <div className="grid gap-3 md:grid-cols-2">
                                <div>
                                  <Label>UTR / Reference Number *</Label>
                                  <Input
                                    placeholder="e.g. HDFC261217994123"
                                    value={bankTransfer.utr}
                                    onChange={(e) => setBankTransfer({ ...bankTransfer, utr: e.target.value.toUpperCase() })}
                                  />
                                  <FieldError>{errors.utr}</FieldError>
                                </div>
                                <div>
                                  <Label>Transfer Date</Label>
                                  <Input
                                    type="date"
                                    value={bankTransfer.transferDate}
                                    onChange={(e) => setBankTransfer({ ...bankTransfer, transferDate: e.target.value })}
                                  />
                                </div>
                              </div>
                            </div>
                          )}

                          {paymentMethod === "purchase-order" && opt.value === "purchase-order" && (
                            <div className="mt-4 grid gap-3 border-t pt-4 md:grid-cols-2">
                              <div>
                                <Label>PO Number *</Label>
                                <Input
                                  placeholder="PO-2026-0042"
                                  value={purchaseOrder.poNumber}
                                  onChange={(e) => setPurchaseOrder({ ...purchaseOrder, poNumber: e.target.value })}
                                />
                                <FieldError>{errors.poNumber}</FieldError>
                              </div>
                              <div>
                                <Label>Payment Terms</Label>
                                <select
                                  className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                                  value={purchaseOrder.paymentTerms}
                                  onChange={(e) => setPurchaseOrder({ ...purchaseOrder, paymentTerms: e.target.value })}
                                >
                                  <option value="Net 15">Net 15</option>
                                  <option value="Net 30">Net 30</option>
                                  <option value="Net 45">Net 45</option>
                                </select>
                              </div>
                              <div className="md:col-span-2">
                                <Label>Company Name *</Label>
                                <Input
                                  placeholder="Registered business name"
                                  value={purchaseOrder.companyName}
                                  onChange={(e) => setPurchaseOrder({ ...purchaseOrder, companyName: e.target.value })}
                                />
                                <FieldError>{errors.companyName}</FieldError>
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </RadioGroup>

                    <FieldError>{errors.razorpay || errors.cod}</FieldError>
                    {serverError && <p className="mt-4 text-sm text-destructive">{serverError}</p>}

                    <div className="mt-6 flex gap-3">
                      <Button variant="outline" onClick={() => setStep(2)} disabled={busy}>Back</Button>
                      <Button size="lg" onClick={handlePlaceOrder} disabled={busy}>
                        {busy
                          ? "Processing…"
                          : paymentMethod === "razorpay"
                          ? `Pay ₹${total.toLocaleString("en-IN")} via Razorpay`
                          : paymentMethod === "cod"
                          ? `Place COD Order — ₹${total.toLocaleString("en-IN")}`
                          : `Submit Order — ₹${total.toLocaleString("en-IN")}`}
                      </Button>
                    </div>
                  </div>
                )}
              </div>

              <div className="rounded-lg border bg-card p-6 h-fit">
                <h2 className="mb-4 text-lg font-bold">Order Summary</h2>
                <div className="space-y-3">
                  {items.map(({ product, quantity }) => (
                    <div key={product.id} className="flex justify-between text-sm">
                      <span className="truncate pr-2">{product.name} × {quantity}</span>
                      <span className="font-medium">₹{(product.price * quantity).toLocaleString("en-IN")}</span>
                    </div>
                  ))}
                </div>
                <div className="mt-4 border-t pt-4">
                  <CouponBox
                    subtotal={subtotal}
                    appliedCoupon={appliedCoupon}
                    onApply={setAppliedCoupon}
                    onRemove={removeCoupon}
                  />
                </div>
                <div className="mt-4 space-y-2 border-t pt-4 text-sm">
                  <div className="flex justify-between"><span>Subtotal</span><span>₹{subtotal.toLocaleString("en-IN")}</span></div>
                  {discountAmount > 0 && (
                    <div className="flex justify-between font-medium text-emerald-700">
                      <span>Discount ({appliedCoupon?.code})</span>
                      <span>−₹{discountAmount.toLocaleString("en-IN")}</span>
                    </div>
                  )}
                  <div className="flex justify-between"><span>Shipping</span><span>{shippingFee === 0 ? "FREE" : `₹${shippingFee}`}</span></div>
                  <div className="flex justify-between border-t pt-2 font-bold text-base"><span>Total</span><span>₹{total.toLocaleString("en-IN")}</span></div>
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      <Footer />
    </div>
  );
}
