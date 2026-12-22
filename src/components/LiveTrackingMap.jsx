import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { ExternalLink, MapPin, Navigation, Route } from "lucide-react";

const vehicleIcon = L.divIcon({
  className: "vidhyum-vehicle-pin",
  html: `<div style="position:relative;width:40px;height:40px;display:flex;align-items:center;justify-content:center;cursor:grab;">
    <span style="position:absolute;inset:2px;border-radius:9999px;background:rgba(37,99,235,0.25);animation:vping 1.6s cubic-bezier(0,0,0.2,1) infinite;"></span>
    <span style="position:relative;width:32px;height:32px;border-radius:9999px;background:#2563EB;border:3px solid #FFFFFF;box-shadow:0 3px 8px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;color:#fff;">
      <svg xmlns="http://www.w3.org/2000/svg" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/>
        <path d="M15 18H9"/>
        <path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/>
        <circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>
      </svg>
    </span>
  </div>`,
  iconSize: [40, 40],
  iconAnchor: [20, 20],
});

const destinationIcon = L.divIcon({
  className: "vidhyum-dest-pin",
  html: `<div style="width:32px;height:32px;border-radius:9999px;background:#10B981;border:3px solid #FFFFFF;box-shadow:0 3px 8px rgba(0,0,0,0.32);display:flex;align-items:center;justify-content:center;color:#fff;">
    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
      <path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/>
      <path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
    </svg>
  </div>`,
  iconSize: [32, 32],
  iconAnchor: [16, 16],
});

const geocodeCache = new Map();

function normalizeIndianAddress(raw) {
  return String(raw || "")
    .replace(/\(\s*w\s*\)/gi, " West ")
    .replace(/\(\s*e\s*\)/gi, " East ")
    .replace(/\(\s*n\s*\)/gi, " North ")
    .replace(/\(\s*s\s*\)/gi, " South ")
    .replace(/\brd\.?\s*no\.?\s*/gi, "Road ")
    .replace(/\brd\.?\b/gi, "Road")
    .replace(/\bst\.?\b/gi, "Street")
    .replace(/\bopp\.?\b/gi, "Opposite")
    .replace(/\bnr\.?\b/gi, "Near")
    .replace(/\s+/g, " ")
    .trim();
}

async function nominatimQuery(params) {
  const qs = new URLSearchParams({ format: "jsonv2", limit: "1", countrycodes: "in", ...params });
  try {
    const resp = await fetch(`https://nominatim.openstreetmap.org/search?${qs.toString()}`, {
      headers: { Accept: "application/json" },
    });
    if (!resp.ok) return null;
    const arr = await resp.json();
    if (Array.isArray(arr) && arr.length > 0) {
      const lat = Number(arr[0].lat);
      const lng = Number(arr[0].lon);
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        return { lat, lng, displayName: arr[0].display_name || "" };
      }
    }
  } catch {
    // ignore transient error
  }
  return null;
}

async function geocodeAddress(address) {
  const clean = String(address || "").trim();
  if (!clean) return null;
  if (geocodeCache.has(clean)) return geocodeCache.get(clean);

  const normalized = normalizeIndianAddress(clean);
  const pinMatch = normalized.match(/\b(\d{6})\b/);
  const pinCode = pinMatch ? pinMatch[1] : "";

  const parts = normalized.split(",").map((p) => p.trim()).filter(Boolean);
  // Drop flat/house prefix like "A-30", "102", "Flat 4B", "Shop 2"
  const withoutFlat =
    parts.length > 1 && /^(?:[a-z]-?\d+|\d+[a-z]?|flat\b|room\b|shop\b|plot\b|office\b|unit\b)/i.test(parts[0])
      ? parts.slice(1)
      : parts;

  // Ordered from most exact (street + locality + city) to exact pincode centroid, avoiding generic "Mumbai" center!
  const candidates = [];
  if (withoutFlat.length > 0) candidates.push({ q: withoutFlat.join(", ") });
  if (withoutFlat.length >= 3) {
    // locality + city + state/pin (e.g. "Malad West, Mumbai, Maharashtra 400097")
    candidates.push({ q: withoutFlat.slice(1).join(", ") });
  }
  if (withoutFlat.length >= 2) {
    // street + locality + city (drop pincode in case OSM has different pin tag)
    const noPin = withoutFlat.map((p) => p.replace(/\b\d{6}\b/g, "").trim()).filter(Boolean);
    candidates.push({ q: noPin.join(", ") });
    if (noPin.length >= 3) candidates.push({ q: noPin.slice(1).join(", ") });
  }
  if (pinCode) {
    // Exact postal code centroid in India
    candidates.push({ postalcode: pinCode, country: "India" });
  }
  if (parts.length >= 2) {
    candidates.push({ q: parts.slice(-2).join(", ") });
  }

  for (const params of candidates) {
    const found = await nominatimQuery(params);
    if (found) {
      geocodeCache.set(clean, found);
      return found;
    }
  }
  return null;
}

async function fetchRoadRoute(from, to) {
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`;
    const resp = await fetch(url);
    if (!resp.ok) return null;
    const data = await resp.json();
    const route = data?.routes?.[0];
    if (!route?.geometry?.coordinates?.length) return null;
    return {
      points: route.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
      distanceKm: (route.distance / 1000).toFixed(1),
      durationMin: Math.max(1, Math.round(route.duration / 60)),
    };
  } catch {
    return null;
  }
}

export function LiveTrackingMap({
  lat,
  lng,
  locationLabel = "",
  destinationAddress = "",
  height = 260,
  allowDemoMove = false,
  onRiderMove = null,
  isDelivered = false,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const riderMarkerRef = useRef(null);
  const destMarkerRef = useRef(null);
  const routeLineRef = useRef(null);
  const fittedRef = useRef(false);
  const onRiderMoveRef = useRef(onRiderMove);

  useEffect(() => {
    onRiderMoveRef.current = onRiderMove;
  }, [onRiderMove]);

  const [destCoords, setDestCoords] = useState(null);
  const [routeMeta, setRouteMeta] = useState(null);

  const hasRider = !isDelivered && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng)) && lat != null && lng != null;
  const numLat = hasRider ? Number(lat) : null;
  const numLng = hasRider ? Number(lng) : null;

  useEffect(() => {
    if (!destinationAddress) return undefined;
    let active = true;
    geocodeAddress(destinationAddress).then((c) => {
      if (active) setDestCoords(c);
    });
    return () => {
      active = false;
    };
  }, [destinationAddress]);

  const resolvedDest = destinationAddress ? destCoords : null;
  const hasAnyPoint = hasRider || Boolean(resolvedDest);

  useEffect(() => {
    if (!hasAnyPoint || !containerRef.current) return;

    const initialCenter = hasRider ? [numLat, numLng] : [resolvedDest.lat, resolvedDest.lng];
    if (!mapRef.current) {
      const map = L.map(containerRef.current, { center: initialCenter, zoom: 14, scrollWheelZoom: false });
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap contributors",
        maxZoom: 19,
      }).addTo(map);
      if (allowDemoMove) {
        map.on("click", (e) => {
          onRiderMoveRef.current?.(e.latlng.lat, e.latlng.lng);
        });
      }
      mapRef.current = map;
      fittedRef.current = false;
    }

    const map = mapRef.current;

    if (hasRider) {
      if (!riderMarkerRef.current) {
        const marker = L.marker([numLat, numLng], { icon: vehicleIcon, draggable: Boolean(allowDemoMove) }).addTo(map);
        if (allowDemoMove) {
          marker.on("dragend", () => {
            const p = marker.getLatLng();
            onRiderMoveRef.current?.(p.lat, p.lng);
          });
        }
        riderMarkerRef.current = marker;
      } else {
        riderMarkerRef.current.setLatLng([numLat, numLng]);
      }
      riderMarkerRef.current.bindPopup(
        `<strong>Delivery Partner</strong>${allowDemoMove ? " (drag to move)" : ""}${locationLabel ? `<br/>${locationLabel}` : ""}<br/><span style="font-family:monospace;font-size:11px;">${numLat.toFixed(5)}, ${numLng.toFixed(5)}</span>`
      );
    } else if (riderMarkerRef.current) {
      riderMarkerRef.current.remove();
      riderMarkerRef.current = null;
      if (routeLineRef.current) {
        routeLineRef.current.remove();
        routeLineRef.current = null;
      }
    }

    if (resolvedDest) {
      if (!destMarkerRef.current) {
        destMarkerRef.current = L.marker([resolvedDest.lat, resolvedDest.lng], { icon: destinationIcon }).addTo(map);
      } else {
        destMarkerRef.current.setLatLng([resolvedDest.lat, resolvedDest.lng]);
      }
      const shortResolved = resolvedDest.displayName ? resolvedDest.displayName.split(",").slice(0, 4).join(", ") : "";
      destMarkerRef.current.bindPopup(
        `<strong>Delivery Address</strong><br/>${destinationAddress}${shortResolved ? `<br/><span style="color:#64748b;font-size:10px;">Pinned: ${shortResolved}</span>` : ""}`
      );
    }

    if (hasRider && resolvedDest) {
      if (!fittedRef.current) {
        map.fitBounds(
          L.latLngBounds([
            [numLat, numLng],
            [resolvedDest.lat, resolvedDest.lng],
          ]),
          { padding: [40, 40], maxZoom: 15 }
        );
        fittedRef.current = true;
      }
    } else if (!fittedRef.current) {
      map.setView(initialCenter, 14);
    }
  }, [hasAnyPoint, hasRider, numLat, numLng, resolvedDest, destCoords, locationLabel, destinationAddress, allowDemoMove]);

  useEffect(() => {
    if (!hasRider || !resolvedDest || !mapRef.current) return undefined;
    let active = true;
    fetchRoadRoute({ lat: numLat, lng: numLng }, resolvedDest).then((r) => {
      if (!active || !mapRef.current) return;
      const map = mapRef.current;
      if (routeLineRef.current) {
        routeLineRef.current.remove();
        routeLineRef.current = null;
      }
      if (r) {
        routeLineRef.current = L.polyline(r.points, { color: "#2563EB", weight: 4, opacity: 0.85 }).addTo(map);
        setRouteMeta({ distanceKm: r.distanceKm, durationMin: r.durationMin });
      } else {
        routeLineRef.current = L.polyline(
          [
            [numLat, numLng],
            [resolvedDest.lat, resolvedDest.lng],
          ],
          { color: "#2563EB", weight: 3, dashArray: "6, 8", opacity: 0.7 }
        ).addTo(map);
        setRouteMeta(null);
      }
    });
    return () => {
      active = false;
    };
  }, [hasRider, numLat, numLng, resolvedDest]);

  const effectiveRouteMeta = hasRider && resolvedDest ? routeMeta : null;

  useEffect(() => {
    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        riderMarkerRef.current = null;
        destMarkerRef.current = null;
        routeLineRef.current = null;
        fittedRef.current = false;
      }
    };
  }, []);

  if (!hasAnyPoint) {
    return (
      <div className="flex flex-col items-center justify-center rounded-lg border border-dashed bg-muted/30 p-6 text-center text-sm text-muted-foreground">
        <MapPin className="mb-2 h-6 w-6 text-muted-foreground/70" />
        <p className="font-medium text-foreground">Waiting for live GPS signal</p>
        <p className="mt-1 max-w-sm text-xs">
          Once the delivery partner shares live GPS, the vehicle icon, buyer delivery pin, and road route appear here automatically.
        </p>
      </div>
    );
  }

  const gmapsUrl = hasRider
    ? `https://www.google.com/maps?q=${numLat},${numLng}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(destinationAddress)}`;
  const directionsUrl =
    hasRider && destinationAddress
      ? `https://www.google.com/maps/dir/?api=1&origin=${numLat},${numLng}&destination=${encodeURIComponent(destinationAddress)}`
      : null;

  return (
    <div className="overflow-hidden rounded-lg border bg-card">
      <style>{`@keyframes vping { 75%, 100% { transform: scale(1.9); opacity: 0; } }`}</style>
      <div ref={containerRef} style={{ height, width: "100%", zIndex: 0 }} />
      <div className="flex flex-wrap items-center justify-between gap-2 border-t bg-muted/30 px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
          {isDelivered ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
              Delivered · Live GPS stopped
            </span>
          ) : hasRider ? (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
              <span className="font-medium text-foreground">Vehicle live</span>
            </span>
          ) : (
            <span>Destination pinned · awaiting rider GPS</span>
          )}
          {effectiveRouteMeta && (
            <span className="inline-flex items-center gap-1 rounded bg-blue-50 px-1.5 py-0.5 font-semibold text-blue-700">
              <Route className="h-3 w-3" /> {effectiveRouteMeta.distanceKm} km · ~{effectiveRouteMeta.durationMin} min
            </span>
          )}
          {locationLabel ? <span className="max-w-[180px] truncate">· {locationLabel}</span> : null}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <a href={gmapsUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
            Google Maps <ExternalLink className="h-3 w-3" />
          </a>
          {directionsUrl && (
            <a href={directionsUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline">
              Directions <Navigation className="h-3 w-3" />
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
