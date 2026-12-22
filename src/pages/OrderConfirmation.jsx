import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { CheckCircle, Clock, Download, Package, AlertCircle, ExternalLink, MapPin, Truck } from "lucide-react";
import { toast } from "sonner";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { Button } from "@/components/ui/button";
import { LiveTrackingMap } from "@/components/LiveTrackingMap";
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

export default function OrderConfirmation() {
  const { orderId } = useParams();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [tracking, setTracking] = useState(null);

  useEffect(() => {
    setLoading(true);
    api(`/orders/${encodeURIComponent(orderId)}`, { auth: true })
      .then((d) => setOrder(d.order))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
    api(`/orders/${encodeURIComponent(orderId)}/tracking`, { auth: true })
      .then((d) => setTracking(d))
      .catch(() => setTracking(null));
  }, [orderId]);

  // Auto-poll every 3s for real-time vehicle location, Shiprocket/Ship24 scans & delivery status
  useEffect(() => {
    if (!orderId) return undefined;
    const id = setInterval(() => {
      api(`/orders/${encodeURIComponent(orderId)}/tracking`, { auth: true })
        .then((d) => {
          setTracking(d);
          if (d.orderStatus) {
            setOrder((prev) => (prev ? { ...prev, status: d.orderStatus.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) } : prev));
          }
        })
        .catch(() => {});
    }, 3000);
    return () => clearInterval(id);
  }, [orderId]);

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

  const payMeta = order ? PAYMENT_STATUS_LABEL[order.paymentStatus] || PAYMENT_STATUS_LABEL.pending : null;
  const isPaid = order?.paymentStatus === "paid";
  const isConfirmed = isPaid || order?.paymentStatus === "cod_pending";

  return (
    <div className="min-h-screen">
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
            {isConfirmed ? (
              <CheckCircle className="mb-4 h-16 w-16 text-success" />
            ) : (
              <Clock className="mb-4 h-16 w-16 text-amber-500" />
            )}
            <h1 className="mb-2 text-3xl font-bold">
              {isConfirmed ? "Order Confirmed!" : "Order Received"}
            </h1>
            <p className="mb-2 text-lg text-muted-foreground">
              {isPaid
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
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" /> Live
                  </span>
                </div>
                {tracking?.delivered ? (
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
                      <p className="text-xs text-muted-foreground">Current Location</p>
                      <p className="flex items-center gap-1.5 font-medium">
                        <MapPin className="h-4 w-4 text-primary" />
                        {tracking.shipment.currentLocation || "In Transit"}
                      </p>
                    </div>
                  </div>

                  <LiveTrackingMap
                    lat={tracking.shipment.lastLat}
                    lng={tracking.shipment.lastLng}
                    locationLabel={tracking.shipment.currentLocation}
                    destinationAddress={`${order.shipping.address}, ${order.shipping.city}, ${order.shipping.state} ${order.shipping.pinCode}`}
                    height={250}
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

            <div className="flex flex-wrap justify-center gap-3">
              <Button variant="outline" onClick={handleInvoice} disabled={downloading}>
                <Download className="mr-2 h-4 w-4" /> {downloading ? "Preparing…" : "Download Invoice"}
              </Button>
              <Link to="/account"><Button variant="outline"><Package className="mr-2 h-4 w-4" /> View Orders</Button></Link>
              <Link to="/products"><Button>Continue Shopping</Button></Link>
            </div>
          </>
        )}
      </div>
      <Footer />
    </div>
  );
}
