import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { CheckCircle2, MapPin, Package, Phone, Truck, XCircle, AlertCircle, IndianRupee, Navigation, Radio, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { LiveTrackingMap } from "@/components/LiveTrackingMap";
import { api } from "@/lib/api";

const STATUS_OPTIONS = ["Picked Up", "In Transit", "Out for Delivery", "Delivered"];

async function reverseGeocode(lat, lng) {
  try {
    const resp = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`,
      { headers: { Accept: "application/json" } }
    );
    if (!resp.ok) return "";
    const json = await resp.json();
    const addr = json.address || {};
    const parts = [
      addr.neighbourhood || addr.suburb || addr.road,
      addr.city || addr.town || addr.village || addr.state_district,
      addr.state,
    ].filter(Boolean);
    return parts.join(", ") || json.display_name?.split(",").slice(0, 3).join(", ") || "";
  } catch {
    return "";
  }
}

export default function RiderDeliveryPage() {
  const { token } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("Out for Delivery");
  const [location, setLocation] = useState("");
  const [note, setNote] = useState("");
  const [coords, setCoords] = useState({ lat: null, lng: null });
  const [sharingGps, setSharingGps] = useState(false);
  const [gpsStatus, setGpsStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [demoQuery, setDemoQuery] = useState("");
  const [searchingDemo, setSearchingDemo] = useState(false);
  const watchIdRef = useRef(null);
  const lastGeoRef = useRef(0);
  const autoStartedRef = useRef(false);
  const locationRef = useRef("");

  useEffect(() => {
    locationRef.current = location;
  }, [location]);

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    setError("");
    try {
      const res = await api(`/rider/${encodeURIComponent(token)}`);
      setData(res);
      if (res.shipment?.currentLocation) setLocation((prev) => prev || res.shipment.currentLocation);
      if (res.shipment?.lastLat != null && res.shipment?.lastLng != null) {
        setCoords({ lat: res.shipment.lastLat, lng: res.shipment.lastLng });
      }
      if (res.shipment?.currentStatus && STATUS_OPTIONS.includes(res.shipment.currentStatus)) {
        setStatus(res.shipment.currentStatus);
      }
    } catch (err) {
      if (!silent) setError(err.message);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  // Auto-poll every 3s so admin/shiprocket/ship24 changes reflect without manual refresh
  useEffect(() => {
    const id = setInterval(() => load({ silent: true }), 3000);
    return () => clearInterval(id);
  }, [load]);

  const pushLiveLocation = useCallback(async (lat, lng) => {
    setCoords({ lat, lng });
    let locLabel = "";
    const now = Date.now();
    // Reverse geocode at most once every 12s to stay polite to Nominatim
    if (now - lastGeoRef.current > 12000) {
      lastGeoRef.current = now;
      locLabel = await reverseGeocode(lat, lng);
      if (locLabel) {
        setLocation(locLabel);
        locationRef.current = locLabel;
      }
    }
    try {
      await api(`/rider/${encodeURIComponent(token)}/location`, {
        method: "POST",
        body: { lat, lng, location: locLabel || locationRef.current.trim() },
      });
      setGpsStatus(`Auto-synced live GPS at ${new Date().toLocaleTimeString("en-IN")}`);
    } catch (err) {
      setGpsStatus(`Sync error: ${err.message}`);
    }
  }, [token]);

  const startLiveGps = useCallback(() => {
    if (watchIdRef.current != null) return;
    if (!("geolocation" in navigator)) {
      setGpsStatus("Browser does not support GPS geolocation.");
      return;
    }
    setSharingGps(true);
    setGpsStatus("Auto-tracking active — requesting device GPS…");
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        pushLiveLocation(pos.coords.latitude, pos.coords.longitude);
      },
      (err) => {
        setSharingGps(false);
        watchIdRef.current = null;
        setGpsStatus(`GPS paused: ${err.message}`);
      },
      { enableHighAccuracy: true, maximumAge: 4000, timeout: 15000 }
    );
  }, [pushLiveLocation]);

  const stopLiveGps = useCallback(() => {
    if (watchIdRef.current != null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setSharingGps(false);
    setGpsStatus("Live GPS paused.");
  }, []);

  // Automatically start live GPS when an active order loads (stops automatically once Delivered)
  useEffect(() => {
    if (!data?.order) return;
    const isFinished = ["Delivered", "Cancelled", "Payment Rejected"].includes(data.order.status);
    if (isFinished) {
      if (watchIdRef.current != null) stopLiveGps();
      return;
    }
    if (!autoStartedRef.current) {
      autoStartedRef.current = true;
      startLiveGps();
    }
  }, [data, startLiveGps, stopLiveGps]);

  useEffect(() => {
    return () => {
      if (watchIdRef.current != null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  const moveVehicleDemo = useCallback(async (lat, lng, labelOverride = "") => {
    // Pause auto device GPS so it doesn't fight back and snap the demo pin away
    if (watchIdRef.current != null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
      setSharingGps(false);
    }
    setCoords({ lat, lng });
    const resolvedLabel = labelOverride || (await reverseGeocode(lat, lng)) || `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
    setLocation(resolvedLabel);
    locationRef.current = resolvedLabel;
    try {
      await api(`/rider/${encodeURIComponent(token)}/location`, {
        method: "POST",
        body: { lat, lng, location: resolvedLabel },
      });
      setGpsStatus(`Demo location set: ${resolvedLabel}`);
      toast.success(`Vehicle moved to ${resolvedLabel}`);
    } catch (err) {
      toast.error(err.message);
    }
  }, [token]);

  const handleDemoSearch = async (e) => {
    e.preventDefault();
    const q = demoQuery.trim();
    if (!q) return;
    setSearchingDemo(true);
    try {
      const qs = new URLSearchParams({ format: "jsonv2", limit: "1", countrycodes: "in", q });
      const resp = await fetch(`https://nominatim.openstreetmap.org/search?${qs.toString()}`, {
        headers: { Accept: "application/json" },
      });
      const arr = await resp.json().catch(() => []);
      if (!Array.isArray(arr) || arr.length === 0) {
        toast.error("Location not found. Try a landmark, road, or city in India.");
        return;
      }
      const item = arr[0];
      const shortName = (item.display_name || q).split(",").slice(0, 3).join(", ");
      await moveVehicleDemo(Number(item.lat), Number(item.lon), shortName);
      setDemoQuery("");
    } catch {
      toast.error("Could not search OpenStreetMap right now.");
    } finally {
      setSearchingDemo(false);
    }
  };

  const submitUpdate = async (codDecision = null, overrideStatus = null) => {
    const nextStatus = overrideStatus || status;
    setStatus(nextStatus);
    setBusy(true);
    try {
      const res = await api(`/rider/${encodeURIComponent(token)}/update`, {
        method: "POST",
        body: {
          status: nextStatus,
          location: location.trim(),
          note: note.trim(),
          lat: coords.lat,
          lng: coords.lng,
          codDecision,
        },
      });
      toast.success(res.message);
      setNote("");
      await load({ silent: true });
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-muted/30 p-4">
        <p className="text-sm text-muted-foreground">Loading delivery assignment…</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-muted/30 p-4 text-center">
        <AlertCircle className="mb-3 h-12 w-12 text-destructive" />
        <h1 className="text-xl font-bold">Invalid Rider Link</h1>
        <p className="mt-1 max-w-sm text-sm text-muted-foreground">{error || "Delivery assignment not found."}</p>
      </div>
    );
  }

  const { order, shipment } = data;
  const codPending = order.isCod && order.paymentStatus === "cod_pending";
  const isPaid = order.paymentStatus === "paid";
  const isRejected = order.paymentStatus === "rejected" || order.status === "Payment Rejected";
  const isFinished = ["Delivered", "Cancelled", "Payment Rejected"].includes(order.status) || order.statusCode === "delivered";
  const destinationStr = `${order.shipping?.address || ""}, ${order.shipping?.city || ""}, ${order.shipping?.state || ""} ${order.shipping?.pinCode || ""}`.trim();

  return (
    <div className="min-h-screen bg-muted/30 px-4 py-8">
      <div className="mx-auto max-w-lg space-y-5">
        <div className="rounded-xl border bg-card p-5 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-primary">
                <Truck className="h-4 w-4" /> Delivery Partner Portal
              </p>
              <h1 className="mt-1 font-mono text-lg font-bold">{order.id}</h1>
              <p className="text-xs text-muted-foreground">
                {shipment.courierName} · AWB: <span className="font-mono font-medium text-foreground">{shipment.awbNumber}</span>
              </p>
            </div>
            <Badge variant={order.status === "Delivered" ? "default" : "secondary"} className={order.status === "Delivered" ? "bg-emerald-600" : ""}>
              {order.status}
            </Badge>
          </div>

          <div className="mt-4 space-y-2 rounded-lg bg-muted/40 p-3 text-sm">
            <p className="font-medium">{order.customerName}</p>
            <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
              {destinationStr}
            </p>
            {order.phone && (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Phone className="h-3.5 w-3.5 shrink-0" /> {order.phone}
              </p>
            )}
          </div>

          <div className="mt-4 border-t pt-3">
            <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <Package className="h-3.5 w-3.5" /> Items
            </p>
            <div className="space-y-1 text-sm">
              {order.items.map((item, idx) => (
                <div key={idx} className="flex justify-between">
                  <span className="text-muted-foreground">{item.name} × {item.quantity}</span>
                  <span className="font-medium">₹{item.lineTotal.toLocaleString("en-IN")}</span>
                </div>
              ))}
              <div className="flex justify-between border-t pt-2 font-bold">
                <span>Total Amount</span>
                <span>₹{order.total.toLocaleString("en-IN")}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Real-Time Route Map & Automatic GPS */}
        <div className="space-y-3 rounded-xl border bg-card p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-base font-semibold">
              <Navigation className="h-4 w-4 text-primary" /> Live Route &amp; GPS
            </h2>
            {!isFinished && (
              <Button
                type="button"
                size="sm"
                variant={sharingGps ? "outline" : "default"}
                onClick={sharingGps ? stopLiveGps : startLiveGps}
              >
                <Radio className={`mr-1.5 h-4 w-4 ${sharingGps ? "text-emerald-600 animate-pulse" : ""}`} />
                {sharingGps ? "Auto GPS On (Pause)" : "Resume Auto GPS"}
              </Button>
            )}
          </div>
          {gpsStatus && <p className="text-xs text-muted-foreground">{gpsStatus}</p>}
          {location && (
            <p className="flex items-center gap-1.5 rounded-md bg-muted/40 px-2.5 py-1.5 text-xs font-medium">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-primary" /> Current: {location}
            </p>
          )}
          <LiveTrackingMap
            lat={isFinished ? null : coords.lat}
            lng={isFinished ? null : coords.lng}
            locationLabel={location || shipment.currentLocation}
            destinationAddress={destinationStr}
            height={280}
            allowDemoMove={!isFinished}
            onRiderMove={moveVehicleDemo}
            isDelivered={isFinished}
          />
          {!isFinished && (
            <form onSubmit={handleDemoSearch} className="flex gap-2 rounded-lg border border-dashed bg-muted/20 p-2.5">
              <Input
                value={demoQuery}
                onChange={(e) => setDemoQuery(e.target.value)}
                placeholder="Demo: type any area/road (or drag/click map)…"
                className="h-8 text-xs"
              />
              <Button type="submit" size="sm" variant="secondary" className="h-8 shrink-0 text-xs" disabled={searchingDemo}>
                <Search className="mr-1 h-3.5 w-3.5" /> {searchingDemo ? "Finding…" : "Move"}
              </Button>
            </form>
          )}
        </div>

        {/* COD Collection Card */}
        {order.isCod && (
          <div className="rounded-xl border bg-card p-5 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-1.5 text-base font-semibold">
                <IndianRupee className="h-4 w-4 text-primary" /> Cash on Delivery Status
              </h2>
              {isPaid ? (
                <Badge className="bg-emerald-600">Paid</Badge>
              ) : isRejected ? (
                <Badge variant="destructive">Not Paid / Refused</Badge>
              ) : (
                <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-100">Collection Pending</Badge>
              )}
            </div>
            <p className="mt-2 text-sm text-muted-foreground">
              {codPending
                ? `Collect ₹${order.total.toLocaleString("en-IN")} (cash or UPI) from the customer before handing over the package.`
                : isPaid
                ? "Payment has been confirmed as collected."
                : "Order was marked as not paid / refused by delivery partner."}
            </p>
          </div>
        )}

        {/* Instant One-Tap Status Updates (no manual location button needed!) */}
        <div className="space-y-4 rounded-xl border bg-card p-5 shadow-sm">
          <div>
            <h2 className="text-base font-semibold">Delivery Status</h2>
            <p className="text-xs text-muted-foreground">
              Location updates automatically via GPS. Tap any status below to sync instantly to Buyer &amp; Admin.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="rider-note">Optional Note (attached to next tap)</Label>
            <Input
              id="rider-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Handed over to security / paid via GPay"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            {STATUS_OPTIONS.map((opt) => {
              const active = order.status === opt || status === opt;
              return (
                <Button
                  key={opt}
                  type="button"
                  size="sm"
                  disabled={busy || (isFinished && opt !== "Delivered")}
                  variant={active ? "default" : "outline"}
                  className={opt === "Delivered" && active ? "bg-emerald-600 hover:bg-emerald-700" : ""}
                  onClick={() => submitUpdate(null, opt)}
                >
                  {opt}
                </Button>
              );
            })}
          </div>

          {order.isCod && (
            <div className="space-y-2 border-t pt-3">
              <p className="text-xs font-semibold text-muted-foreground">COD Payment Status (Rider Control)</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Button
                  type="button"
                  className={isPaid ? "bg-emerald-600 text-white hover:bg-emerald-700" : "border-emerald-600 text-emerald-700 hover:bg-emerald-50"}
                  variant={isPaid ? "default" : "outline"}
                  disabled={busy}
                  onClick={() => submitUpdate("paid", "Delivered")}
                >
                  <CheckCircle2 className="mr-1.5 h-4 w-4" /> {isPaid ? "Paid (Confirmed)" : "Mark Paid & Delivered"}
                </Button>
                <Button
                  type="button"
                  variant={isRejected ? "destructive" : "outline"}
                  className={!isRejected ? "border-destructive/50 text-destructive hover:bg-destructive/10" : ""}
                  disabled={busy}
                  onClick={() => submitUpdate("not_paid", "Exception")}
                >
                  <XCircle className="mr-1.5 h-4 w-4" /> {isRejected ? "Not Paid / Refused" : "Mark Not Paid"}
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
