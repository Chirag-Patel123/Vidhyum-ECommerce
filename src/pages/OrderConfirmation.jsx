import { useEffect, useRef, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { CheckCircle, Clock, Download, Package, AlertCircle, ExternalLink, MapPin, PartyPopper, Star, Truck } from "lucide-react";
import { toast } from "sonner";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { LiveTrackingMap } from "@/components/LiveTrackingMap";
import { ReturnRequestDialog } from "@/components/orders/ReturnRequestDialog";
import { api } from "@/lib/api";
import { downloadInvoice } from "@/lib/invoice";

const PAYMENT_STATUS_LABEL = {
  paid: { text: "Paid", cls: "text-success" },
  pending_verification: { text: "Awaiting Payment Verification", cls: "text-amber-600" },
  po_pending: { text: "Pending PO Approval", cls: "text-amber-600" },
  cod_pending: { text: "Cash on Delivery (Pay on Delivery)", cls: "text-amber-600" },
  rejected: { text: "Payment Rejected", cls: "text-destructive" },
  pending: { text: "Payment Pending", cls: "text-destructive" },
};

const CONFETTI_PIECES = Array.from({ length: 36 }, (_, i) => ({
  id: i,
  left: (i * 2.8) % 100,
  delay: (i % 9) * 0.12,
  duration: 2.2 + (i % 5) * 0.35,
  color: ["#2563EB", "#10B981", "#F59E0B", "#EC4899", "#8B5CF6", "#06B6D4"][i % 6],
  rotate: (i * 47) % 360,
}));

export default function OrderConfirmation() {
  const { orderId } = useParams();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [tracking, setTracking] = useState(null);

  const [celebrateOpen, setCelebrateOpen] = useState(false);
  const [showConfetti, setShowConfetti] = useState(false);
  const [rating, setRating] = useState(5);
  const [feedbackComment, setFeedbackComment] = useState("");
  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  const [feedbackDone, setFeedbackDone] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);
  const celebratedRef = useRef(false);

  const applyTrackingData = (d) => {
    setTracking(d);
    if (d?.shipment?.deliveryRating) {
      setRating(d.shipment.deliveryRating);
      setFeedbackComment(d.shipment.deliveryFeedback || "");
      setFeedbackDone(true);
    }
    if (d?.delivered && !celebratedRef.current) {
      celebratedRef.current = true;
      const seenKey = `vidhyum-celebrated-${orderId}`;
      const alreadySeen = sessionStorage.getItem(seenKey) === "1";
      if (!alreadySeen || !d?.shipment?.deliveryRating) {
        setShowConfetti(true);
        setCelebrateOpen(true);
        sessionStorage.setItem(seenKey, "1");
        setTimeout(() => setShowConfetti(false), 4500);
      }
    }
  };

  useEffect(() => {
    setLoading(true);
    api(`/orders/${encodeURIComponent(orderId)}`, { auth: true })
      .then((d) => setOrder(d.order))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
    api(`/orders/${encodeURIComponent(orderId)}/tracking`, { auth: true })
      .then(applyTrackingData)
      .catch(() => setTracking(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  const isDelivered = Boolean(tracking?.delivered) || String(order?.status || "").toLowerCase() === "delivered";

  // Auto-poll every 3s until delivered — stops immediately once delivery is complete!
  useEffect(() => {
    if (!orderId || isDelivered) return undefined;
    const id = setInterval(() => {
      api(`/orders/${encodeURIComponent(orderId)}/tracking`, { auth: true })
        .then((d) => {
          applyTrackingData(d);
          if (d.orderStatus) {
            setOrder((prev) =>
              prev ? { ...prev, status: d.orderStatus.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) } : prev
            );
          }
        })
        .catch(() => {});
    }, 3000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId, isDelivered]);

  const handleInvoice = async () => {
    setDownloading(true);
    try {
      await downloadInvoice(order.id);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setDownloading(false);
    }
  };

  const handleSubmitFeedback = async (e) => {
    e.preventDefault();
    setSubmittingFeedback(true);
    try {
      const res = await api(`/orders/${encodeURIComponent(orderId)}/feedback`, {
        method: "POST",
        auth: true,
        body: { rating, comment: feedbackComment.trim() },
      });
      toast.success(res.message || "Thank you for your feedback!");
      setFeedbackDone(true);
      setCelebrateOpen(false);
      if (res.shipment) {
        setTracking((prev) => (prev ? { ...prev, shipment: res.shipment } : prev));
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmittingFeedback(false);
    }
  };

  const payMeta = order ? PAYMENT_STATUS_LABEL[order.paymentStatus] || PAYMENT_STATUS_LABEL.pending : null;
  const isPaid = order?.paymentStatus === "paid";
  const isConfirmed = isPaid || order?.paymentStatus === "cod_pending";

  const renderFeedbackForm = () =>
    feedbackDone ? (
      <div className="space-y-2 text-center py-2">
        <div className="flex justify-center gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <Star key={n} className={`h-5 w-5 ${n <= rating ? "fill-amber-400 text-amber-400" : "text-muted-foreground/30"}`} />
          ))}
        </div>
        <p className="text-sm font-medium text-emerald-700">Thank you! Your delivery feedback has been recorded.</p>
        {feedbackComment && <p className="text-xs text-muted-foreground italic">“{feedbackComment}”</p>}
      </div>
    ) : (
      <form onSubmit={handleSubmitFeedback} className="space-y-3 text-left">
        <div>
          <p className="mb-1.5 text-xs font-semibold text-muted-foreground">How was your delivery experience?</p>
          <div className="flex items-center gap-1.5">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setRating(n)}
                className="rounded p-1 transition hover:scale-110"
                aria-label={`Rate ${n} stars`}
              >
                <Star className={`h-7 w-7 ${n <= rating ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40"}`} />
              </button>
            ))}
            <span className="ml-2 text-xs font-medium text-muted-foreground">{rating}/5</span>
          </div>
        </div>
        <div>
          <textarea
            rows={2}
            value={feedbackComment}
            onChange={(e) => setFeedbackComment(e.target.value)}
            placeholder="Optional feedback about the rider, packaging, or delivery speed…"
            className="w-full rounded-md border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>
        <Button type="submit" size="sm" className="w-full" disabled={submittingFeedback}>
          {submittingFeedback ? "Submitting…" : "Submit Delivery Feedback"}
        </Button>
      </form>
    );

  return (
    <div className="min-h-screen">
      {showConfetti && (
        <div className="pointer-events-none fixed inset-0 z-[100] overflow-hidden" aria-hidden="true">
          <style>{`
            @keyframes vconfetti {
              0% { transform: translateY(-10vh) rotate(0deg); opacity: 1; }
              100% { transform: translateY(105vh) rotate(720deg); opacity: 0; }
            }
          `}</style>
          {CONFETTI_PIECES.map((p) => (
            <span
              key={p.id}
              style={{
                position: "absolute",
                top: "-12px",
                left: `${p.left}%`,
                width: "10px",
                height: "16px",
                borderRadius: "2px",
                backgroundColor: p.color,
                transform: `rotate(${p.rotate}deg)`,
                animation: `vconfetti ${p.duration}s ease-in ${p.delay}s forwards`,
              }}
            />
          ))}
        </div>
      )}

      <Header />
      <div className="container mx-auto flex flex-col items-center px-4 py-12 text-center">
        {loading ? (
          <p className="text-muted-foreground">Loading order details…</p>
        ) : error ? (
          <div className="max-w-md space-y-4">
            <AlertCircle className="mx-auto h-12 w-12 text-destructive" />
            <h1 className="text-2xl font-bold">Could not load order</h1>
            <p className="text-sm text-muted-foreground">{error}</p>
            <div className="flex justify-center gap-3">
              <Link to="/account"><Button variant="outline">View My Orders</Button></Link>
              <Link to="/products"><Button>Continue Shopping</Button></Link>
            </div>
          </div>
        ) : (
          <>
            {isDelivered ? (
              <PartyPopper className="mb-4 h-16 w-16 text-emerald-600" />
            ) : isConfirmed ? (
              <CheckCircle className="mb-4 h-16 w-16 text-success" />
            ) : (
              <Clock className="mb-4 h-16 w-16 text-amber-500" />
            )}
            <h1 className="mb-2 text-3xl font-bold">
              {isDelivered ? "Order Delivered! 🎉" : isConfirmed ? "Order Confirmed!" : "Order Received"}
            </h1>
            <p className="mb-2 text-lg text-muted-foreground">
              {isDelivered
                ? "Your items have been delivered. Live GPS tracking has now ended."
                : isPaid
                ? "Thank you for your payment. Your order is being prepared."
                : order.paymentStatus === "cod_pending"
                ? "Order confirmed for Cash on Delivery. Please pay upon delivery."
                : `Current status: ${order.status}`}
            </p>
            <p className="mb-8 font-mono text-sm">
              Order ID: <span className="font-bold">{order.id}</span>
            </p>

            <div className="mb-8 w-full max-w-xl space-y-4 rounded-lg border bg-card p-6 text-left">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Order Status</span>
                <span className="font-medium">{order.status}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Payment Status</span>
                <span className={`font-medium ${payMeta.cls}`}>{payMeta.text}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Payment Method</span>
                <span className="font-medium">{order.paymentSummary || order.paymentMethod}</span>
              </div>
              {order.paymentId && (
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Transaction ID</span>
                  <span className="font-mono text-xs font-medium">{order.paymentId}</span>
                </div>
              )}
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Estimated Delivery</span>
                <span className="font-medium">{order.estimatedDelivery}</span>
              </div>
              <div className="border-t pt-3 text-sm">
                <p className="mb-1 text-muted-foreground">Shipping Address</p>
                <p className="font-medium">
                  {order.shipping.firstName} {order.shipping.lastName}
                  {order.shipping.company ? ` · ${order.shipping.company}` : ""}
                </p>
                <p className="text-muted-foreground">
                  {order.shipping.address}, {order.shipping.city}, {order.shipping.state} {order.shipping.pinCode}
                </p>
              </div>
              <div className="border-t pt-3 space-y-2 text-sm">
                <p className="font-medium">Items</p>
                {order.items.map((item) => (
                  <div key={item.productId} className="flex justify-between">
                    <span className="text-muted-foreground">{item.name} × {item.quantity}</span>
                    <span className="font-medium">₹{item.lineTotal.toLocaleString("en-IN")}</span>
                  </div>
                ))}
                {order.discountAmount > 0 && (
                  <div className="flex justify-between text-emerald-700 font-medium">
                    <span>Discount{order.couponCode ? ` (${order.couponCode})` : ""}</span>
                    <span>−₹{Number(order.discountAmount).toLocaleString("en-IN")}</span>
                  </div>
                )}
                <div className="flex justify-between border-t pt-2">
                  <span className="text-muted-foreground">Shipping</span>
                  <span>{order.shippingFee === 0 ? "FREE" : `₹${order.shippingFee}`}</span>
                </div>
                <div className="flex justify-between font-bold text-base">
                  <span>Total</span>
                  <span>₹{order.total.toLocaleString("en-IN")}</span>
                </div>
              </div>
            </div>

            <div className="mb-8 w-full max-w-xl rounded-lg border bg-card p-6 text-left">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Truck className="h-5 w-5 text-primary" />
                  <h2 className="text-base font-semibold">Live Delivery Tracking</h2>
                  {!isDelivered && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" /> Live
                    </span>
                  )}
                </div>
                {isDelivered ? (
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                    Delivered
                  </span>
                ) : tracking?.shipment ? (
                  <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-medium text-blue-700">
                    {tracking.shipment.currentStatus}
                  </span>
                ) : (
                  <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                    Awaiting Dispatch
                  </span>
                )}
              </div>

              {tracking?.shipment ? (
                <div className="space-y-4 text-sm">
                  <div className="grid grid-cols-1 gap-3 rounded-md bg-muted/40 p-3 sm:grid-cols-2">
                    <div>
                      <p className="text-xs text-muted-foreground">Courier ({tracking.shipment.provider?.toUpperCase()})</p>
                      <p className="font-medium">{tracking.shipment.courierName}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">AWB / Tracking No.</p>
                      <p className="font-mono font-medium">{tracking.shipment.awbNumber || "Pending AWB"}</p>
                    </div>
                    <div className="sm:col-span-2">
                      <p className="text-xs text-muted-foreground">{isDelivered ? "Delivered Location" : "Current Location"}</p>
                      <p className="flex items-center gap-1.5 font-medium">
                        <MapPin className="h-4 w-4 text-primary" />
                        {tracking.shipment.currentLocation || "In Transit"}
                      </p>
                    </div>
                  </div>

                  <LiveTrackingMap
                    lat={isDelivered ? null : tracking.shipment.lastLat}
                    lng={isDelivered ? null : tracking.shipment.lastLng}
                    locationLabel={tracking.shipment.currentLocation}
                    destinationAddress={`${order.shipping.address}, ${order.shipping.city}, ${order.shipping.state} ${order.shipping.pinCode}`}
                    height={250}
                    isDelivered={isDelivered}
                  />

                  {tracking.shipment.trackingUrl && (
                    <a
                      href={tracking.shipment.trackingUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
                    >
                      Open carrier tracking page <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}

                  {Array.isArray(tracking.shipment.events) && tracking.shipment.events.length > 0 && (
                    <div className="space-y-3 border-t pt-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Tracking Timeline
                      </p>
                      <ol className="relative ml-2 space-y-3 border-l border-border pl-4">
                        {tracking.shipment.events.map((evt, idx) => (
                          <li key={evt.id} className="relative">
                            <span
                              className={`absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full ${
                                idx === 0 ? "bg-primary ring-4 ring-primary/15" : "bg-muted-foreground/40"
                              }`}
                            />
                            <p className="font-medium">{evt.status}</p>
                            {evt.description && evt.description !== evt.status && (
                              <p className="text-xs text-muted-foreground">{evt.description}</p>
                            )}
                            <p className="text-xs text-muted-foreground">
                              {evt.location ? `${evt.location} · ` : ""}
                              {new Date(evt.eventTime).toLocaleString("en-IN", {
                                dateStyle: "medium",
                                timeStyle: "short",
                              })}
                            </p>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Shiprocket / Ship24 tracking has not been assigned yet. Once our warehouse dispatches your order, live delivery details and vehicle map will appear here automatically.
                </p>
              )}
            </div>

            {isDelivered && (
              <div className="mb-8 w-full max-w-xl rounded-lg border border-emerald-200 bg-emerald-50/40 p-6 text-left">
                <div className="mb-3 flex items-center gap-2">
                  <PartyPopper className="h-5 w-5 text-emerald-600" />
                  <h2 className="text-base font-semibold">Delivery Feedback</h2>
                </div>
                {renderFeedbackForm()}
              </div>
            )}

            <div className="flex flex-wrap justify-center gap-3">
              <Button variant="outline" onClick={handleInvoice} disabled={downloading}>
                <Download className="mr-2 h-4 w-4" /> {downloading ? "Preparing…" : "Download Invoice"}
              </Button>
              {isDelivered && (
                <Button variant="outline" onClick={() => setReturnOpen(true)}>
                  Request Return / Replace
                </Button>
              )}
              <Link to="/account"><Button variant="outline"><Package className="mr-2 h-4 w-4" /> View Orders</Button></Link>
              <Link to="/products"><Button>Continue Shopping</Button></Link>
            </div>
            {isDelivered && (
              <p className="mt-4 text-xs text-muted-foreground">
                Protected by our <Link to="/returns-policy" className="font-medium text-primary hover:underline">7-day Return, Replacement & Refund Policy</Link>.
              </p>
            )}
          </>
        )}
      </div>

      <ReturnRequestDialog
        open={returnOpen}
        onOpenChange={setReturnOpen}
        order={order}
      />

      <Dialog open={celebrateOpen} onOpenChange={setCelebrateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader className="text-center sm:text-center">
            <div className="mx-auto mb-2 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
              <PartyPopper className="h-8 w-8" />
            </div>
            <DialogTitle className="text-xl">Items Delivered! 🎉</DialogTitle>
            <DialogDescription>
              Order <span className="font-mono font-semibold text-foreground">{orderId}</span> has been delivered safely. Live GPS tracking has been turned off.
            </DialogDescription>
          </DialogHeader>
          <div className="pt-2">{renderFeedbackForm()}</div>
        </DialogContent>
      </Dialog>

      <Footer />
    </div>
  );
}
