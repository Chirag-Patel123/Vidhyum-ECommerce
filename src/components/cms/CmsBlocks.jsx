import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { Button } from "@/components/ui/button";

const API_BASE = import.meta.env.VITE_API_URL || "/api";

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

export function useCmsBanners() {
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

  return {
    announcements: banners.filter((b) => b.placement === "announcement_bar"),
    heroes: banners.filter((b) => b.placement === "hero"),
    midStrips: banners.filter((b) => b.placement === "mid_strip"),
    popups: banners.filter((b) => b.placement === "popup"),
  };
}

export function CmsAnnouncementBar({ items = [] }) {
  const [dismissed, setDismissed] = useState(false);
  if (dismissed || !items.length) return null;
  const item = items[0];

  return (
    <div
      className="relative flex items-center justify-center gap-3 px-10 py-2 text-center text-sm font-medium"
      style={{ backgroundColor: item.bg_color || "#6C4CF1", color: item.text_color || "#FFFFFF" }}
    >
      <span>
        <strong>{item.title}</strong>
        {item.subtitle ? ` — ${item.subtitle}` : ""}
      </span>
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
          <img
            src={current.image_url}
            alt={current.title}
            className="h-[220px] w-full object-cover sm:h-[300px]"
          />
        ) : null}
        <div
          className={
            current.image_url
              ? "absolute inset-0 flex flex-col justify-center bg-gradient-to-r from-black/65 via-black/35 to-transparent p-6 sm:p-10"
              : "flex min-h-[180px] flex-col justify-center p-6 sm:p-10"
          }
        >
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
              className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-black/35 p-2 text-white hover:bg-black/55"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              aria-label="Next banner"
              onClick={next}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-black/35 p-2 text-white hover:bg-black/55"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
            <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1.5">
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

  if (!open || !item) return null;

  const close = () => {
    sessionStorage.setItem(`vidhyum_cms_popup_${item.id}`, "1");
    setOpen(false);
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-4">
      <div
        className="relative w-full max-w-md overflow-hidden rounded-2xl shadow-2xl"
        style={{ backgroundColor: item.bg_color || "#FFFFFF", color: item.text_color || "#1E2235" }}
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
          <img src={item.image_url} alt={item.title} className="h-48 w-full object-cover" />
        )}
        <div className="p-6 text-center">
          <h3 className="text-xl font-extrabold">{item.title}</h3>
          {item.subtitle && <p className="mt-2 text-sm opacity-90">{item.subtitle}</p>}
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
