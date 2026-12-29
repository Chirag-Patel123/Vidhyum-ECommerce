import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Check, ChevronLeft, ChevronRight, Clock, Copy, X } from "lucide-react";
import { Button } from "@/components/ui/button";

function useCountdown(endDate) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!endDate) return;
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, [endDate]);

  if (!endDate) return null;
  const target = new Date(endDate).getTime();
  if (Number.isNaN(target)) return null;
  const diff = target - now;
  if (diff <= 0) return { expired: true, label: "Offer ended", lastDate: "" };

  const totalMinutes = Math.floor(diff / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  const hh = String(hours).padStart(2, "0");
  const mm = String(minutes).padStart(2, "0");
  const label = days > 0 ? `${days}d ${hh}h ${mm}m left` : `${hh}h ${mm}m left`;
  const lastDate = new Date(endDate).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  return { expired: false, label, lastDate };
}

function OfferCountdown({ endDate, compact = false }) {
  const info = useCountdown(endDate);
  if (!info || info.expired) return null;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded border border-white/30 bg-black/30 font-semibold text-white backdrop-blur-sm ${
        compact ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs"
      }`}
      title={`Offer valid until ${info.lastDate}`}
    >
      <Clock className={compact ? "h-3 w-3 shrink-0" : "h-3.5 w-3.5 shrink-0"} />
      <span>{info.label}</span>
      {!compact && info.lastDate && (
        <span className="hidden opacity-80 sm:inline">· Ends {info.lastDate}</span>
      )}
    </span>
  );
}

function CouponPill({ code }) {
  const [copied, setCopied] = useState(false);
  if (!code) return null;
  const copy = (e) => {
    e.preventDefault();
    e.stopPropagation();
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };
  return (
    <button
      type="button"
      onClick={copy}
      title="Click to copy offer code"
      className="inline-flex items-center gap-1.5 rounded border border-dashed border-white/70 bg-white/15 px-2.5 py-0.5 font-mono text-xs font-bold tracking-wide hover:bg-white/25"
    >
      {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
      <span>{copied ? "COPIED!" : code}</span>
    </button>
  );
}

const API_BASE = import.meta.env.VITE_API_URL || "/api";

function isVideoMedia(item) {
  if (!item) return false;
  if (item.media_type === "video") return true;
  return /\.(mp4|webm)(\?|$)/i.test(item.image_url || "");
}

function BannerMedia({ item, className }) {
  if (!item?.image_url) return null;
  const animClass =
    item.animation_style && item.animation_style !== "none"
      ? `cms-anim-${item.animation_style}`
      : "";
  const combined = `${className} ${animClass}`.trim();

  if (isVideoMedia(item)) {
    return (
      <video
        src={item.image_url}
        autoPlay
        loop
        muted
        playsInline
        className={combined}
      />
    );
  }
  return <img src={item.image_url} alt={item.title} className={combined} />;
}

export function useCmsSiteSettings() {
  const [settings, setSettings] = useState(null);

  useEffect(() => {
    let active = true;
    fetch(`${API_BASE}/cms/site-settings`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data) {
          setSettings(data);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  return settings;
}

function matchesCurrentPage(banner, pathname) {
  if (!pathname) return true;
  const pages = Array.isArray(banner?.target_pages) ? banner.target_pages : [];
  if (banner?.show_on_all_pages || pages.includes("*")) return true;
  if (pages.length === 0) return pathname === "/";
  return pages.includes(pathname);
}

export function useCmsBanners(pathname = null) {
  const [banners, setBanners] = useState([]);

  useEffect(() => {
    let active = true;
    fetch(`${API_BASE}/cms/banners`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && Array.isArray(data?.banners)) {
          setBanners(data.banners);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const visible = banners.filter((b) => matchesCurrentPage(b, pathname));

  return {
    announcements: visible.filter((b) => b.placement === "announcement_bar"),
    heroes: visible.filter((b) => b.placement === "hero"),
    subBanners: visible.filter((b) => b.placement === "sub_banner"),
    midStrips: visible.filter((b) => b.placement === "mid_strip"),
    popups: visible.filter((b) => b.placement === "popup"),
  };
}

export function CmsAnnouncementBar({ items = [] }) {
  const [dismissed, setDismissed] = useState(false);
  if (dismissed || !items.length) return null;
  const item = items[0];

  return (
    <div
      className="relative flex flex-wrap items-center justify-center gap-2.5 px-10 py-2 text-center text-sm font-medium"
      style={{ backgroundColor: item.bg_color || "#6C4CF1", color: item.text_color || "#FFFFFF" }}
    >
      {item.badge_text && (
        <span className="rounded bg-warning px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-foreground">
          {item.badge_text}
        </span>
      )}
      <span>
        <strong>{item.title}</strong>
        {item.subtitle ? ` — ${item.subtitle}` : ""}
      </span>
      <CouponPill code={item.coupon_code} />
      <OfferCountdown endDate={item.end_date} compact />
      {item.cta_text && item.cta_link && (
        <Link
          to={item.cta_link}
          className="rounded-full bg-white/20 px-3 py-0.5 text-xs font-bold underline-offset-2 hover:bg-white/30"
        >
          {item.cta_text}
        </Link>
      )}
      <button
        type="button"
        aria-label="Close announcement"
        onClick={() => setDismissed(true)}
        className="absolute right-3 rounded p-1 opacity-80 hover:opacity-100"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

export function CmsHeroCarousel({ items = [] }) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (items.length <= 1) return;
    const timer = setInterval(() => {
      setIndex((i) => (i + 1) % items.length);
    }, 6000);
    return () => clearInterval(timer);
  }, [items.length]);

  if (!items.length) return null;
  const current = items[index % items.length];

  const prev = () => setIndex((i) => (i - 1 + items.length) % items.length);
  const next = () => setIndex((i) => (i + 1) % items.length);

  return (
    <section className="container mx-auto px-4 pt-6">
      <div
        className="relative overflow-hidden rounded-2xl shadow-md"
        style={{ backgroundColor: current.bg_color || "#6C4CF1", color: current.text_color || "#FFFFFF" }}
      >
        {current.image_url ? (
          <>
            <BannerMedia
              item={current}
              className="h-[240px] w-full object-cover sm:h-[320px] lg:h-[360px]"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/75 via-black/45 to-transparent" />
          </>
        ) : null}
        <div
          className={
            current.image_url
              ? "absolute inset-0 z-20 flex flex-col justify-center p-6 sm:p-10"
              : "relative z-20 flex min-h-[190px] flex-col justify-center p-6 sm:p-10"
          }
        >
          {(current.badge_text || current.coupon_code || current.end_date) && (
            <div className="mb-2.5 flex flex-wrap items-center gap-2">
              {current.badge_text && (
                <span className="rounded bg-warning px-2.5 py-0.5 text-xs font-extrabold uppercase tracking-wide text-foreground">
                  {current.badge_text}
                </span>
              )}
              <CouponPill code={current.coupon_code} />
              <OfferCountdown endDate={current.end_date} />
            </div>
          )}
          <h2 className="max-w-xl text-2xl font-extrabold sm:text-4xl">{current.title}</h2>
          {current.subtitle && (
            <p className="mt-2 max-w-lg text-sm opacity-90 sm:text-base">{current.subtitle}</p>
          )}
          {current.cta_text && current.cta_link && (
            <div className="mt-4">
              <Link to={current.cta_link}>
                <Button size="lg" className="bg-white text-black hover:bg-white/90 font-semibold">
                  {current.cta_text}
                </Button>
              </Link>
            </div>
          )}
        </div>

        {items.length > 1 && (
          <>
            <button
              type="button"
              aria-label="Previous banner"
              onClick={prev}
              className="absolute left-3 top-1/2 z-30 -translate-y-1/2 rounded-full bg-black/35 p-2 text-white hover:bg-black/55"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              aria-label="Next banner"
              onClick={next}
              className="absolute right-3 top-1/2 z-30 -translate-y-1/2 rounded-full bg-black/35 p-2 text-white hover:bg-black/55"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
            <div className="absolute bottom-3 left-1/2 z-30 flex -translate-x-1/2 gap-1.5">
              {items.map((it, i) => (
                <button
                  key={it.id}
                  type="button"
                  aria-label={`Slide ${i + 1}`}
                  onClick={() => setIndex(i)}
                  className={`h-2 rounded-full transition-all ${i === index % items.length ? "w-6 bg-white" : "w-2 bg-white/50"}`}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

export function CmsPromoSubBanners({ items = [] }) {
  if (!items.length) return null;
  const gridCols =
    items.length === 1
      ? "grid-cols-1"
      : items.length === 2
      ? "grid-cols-1 md:grid-cols-2"
      : "grid-cols-1 md:grid-cols-2 lg:grid-cols-3";

  return (
    <section className="container mx-auto px-4 pt-5">
      <div className={`grid gap-4 ${gridCols}`}>
        {items.map((item) => (
          <div
            key={item.id}
            className="relative flex flex-col justify-between overflow-hidden rounded-xl p-5 shadow-sm transition-transform hover:-translate-y-0.5"
            style={{ backgroundColor: item.bg_color || "#1E3A8A", color: item.text_color || "#FFFFFF" }}
          >
            {item.image_url && (
              <>
                <BannerMedia
                  item={item}
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/80 via-black/55 to-black/25" />
              </>
            )}
            <div className="relative z-10">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                {item.badge_text && (
                  <span className="rounded bg-warning px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-foreground">
                    {item.badge_text}
                  </span>
                )}
                <CouponPill code={item.coupon_code} />
                <OfferCountdown endDate={item.end_date} compact />
              </div>
              <h3 className="text-lg font-extrabold leading-snug">{item.title}</h3>
              {item.subtitle && <p className="mt-1 text-xs opacity-90 sm:text-sm">{item.subtitle}</p>}
            </div>
            {item.cta_text && item.cta_link && (
              <div className="relative z-10 mt-4">
                <Link
                  to={item.cta_link}
                  className="inline-flex items-center gap-1.5 rounded-md bg-white px-3.5 py-1.5 text-xs font-bold text-slate-900 hover:bg-white/90"
                >
                  <span>{item.cta_text}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

export function CmsMidStrip({ items = [] }) {
  if (!items.length) return null;
  const item = items[0];

  return (
    <section className="container mx-auto px-4 pb-8">
      <div
        className="flex flex-col items-start justify-between gap-4 rounded-xl px-6 py-5 shadow-sm sm:flex-row sm:items-center"
        style={{ backgroundColor: item.bg_color || "#6C4CF1", color: item.text_color || "#FFFFFF" }}
      >
        <div>
          <div className="mb-1.5 flex flex-wrap items-center gap-2">
            <CouponPill code={item.coupon_code} />
            <OfferCountdown endDate={item.end_date} compact />
          </div>
          <h3 className="text-lg font-bold sm:text-xl">{item.title}</h3>
          {item.subtitle && <p className="text-sm opacity-90">{item.subtitle}</p>}
        </div>
        {item.cta_text && item.cta_link && (
          <Link to={item.cta_link}>
            <Button className="bg-white text-black hover:bg-white/90 font-semibold whitespace-nowrap">
              {item.cta_text}
            </Button>
          </Link>
        )}
      </div>
    </section>
  );
}

export function CmsPopup({ items = [] }) {
  const [open, setOpen] = useState(false);
  const item = items[0];

  useEffect(() => {
    if (!item) return;
    const key = `vidhyum_cms_popup_${item.id}`;
    if (!sessionStorage.getItem(key)) {
      setOpen(true);
    }
  }, [item]);

  useEffect(() => {
    if (!open || !item) return;
    const onKey = (e) => {
      if (e.key === "Escape") {
        sessionStorage.setItem(`vidhyum_cms_popup_${item.id}`, "1");
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, item]);

  if (!open || !item) return null;

  const close = () => {
    sessionStorage.setItem(`vidhyum_cms_popup_${item.id}`, "1");
    setOpen(false);
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-3 sm:p-4"
      onClick={close}
    >
      <div
        className="relative max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl shadow-2xl"
        style={{ backgroundColor: item.bg_color || "#FFFFFF", color: item.text_color || "#1E2235" }}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          aria-label="Close popup"
          onClick={close}
          className="absolute right-3 top-3 z-10 rounded-full bg-black/35 p-1.5 text-white hover:bg-black/55"
        >
          <X className="h-4 w-4" />
        </button>
        {item.image_url && (
          <BannerMedia item={item} className="h-40 w-full object-cover sm:h-48" />
        )}
        <div className="relative z-10 p-4 text-center sm:p-6">
          {(item.badge_text || item.end_date) && (
            <div className="mb-2 flex flex-wrap items-center justify-center gap-2">
              {item.badge_text && (
                <span className="rounded bg-warning px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-foreground">
                  {item.badge_text}
                </span>
              )}
              <OfferCountdown endDate={item.end_date} compact />
            </div>
          )}
          <h3 className="text-xl font-extrabold">{item.title}</h3>
          {item.subtitle && <p className="mt-2 text-sm opacity-90">{item.subtitle}</p>}
          {item.coupon_code && (
            <div className="mt-2 flex justify-center">
              <CouponPill code={item.coupon_code} />
            </div>
          )}
          {item.cta_text && item.cta_link && (
            <Link to={item.cta_link} onClick={close} className="mt-4 inline-block">
              <Button className="bg-white text-black hover:bg-white/90 font-semibold">
                {item.cta_text}
              </Button>
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
