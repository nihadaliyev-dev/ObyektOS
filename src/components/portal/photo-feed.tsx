"use client";

import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

export interface FeedGroup {
  label: string;
  logs: { id: string; stageName: string | null; summary: string; photos: string[] }[];
}

interface Slide {
  src: string;
  caption: string;
}

/**
 * Published site-log updates grouped by date, with a fullscreen lightbox (keyboard, swipe, focus
 * returned on close). Receives only client-safe strings from the server.
 */
export function PhotoFeed({ groups }: { groups: FeedGroup[] }) {
  const slides: Slide[] = groups.flatMap((g) => g.logs.flatMap((l) => l.photos.map((src) => ({ src, caption: l.summary }))));
  const [index, setIndex] = useState<number | null>(null);
  const opener = useRef<HTMLElement | null>(null);

  const open = (i: number, el: HTMLElement) => {
    opener.current = el;
    setIndex(i);
  };
  const close = useCallback(() => {
    setIndex(null);
    opener.current?.focus();
  }, []);

  let cursor = 0;
  return (
    <>
      <div className="space-y-8">
        {groups.map((group) => (
          <section key={group.label} aria-label={group.label}>
            <h3 className="sticky top-0 z-10 -mx-4 bg-background/95 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground backdrop-blur">{group.label}</h3>
            <div className="mt-2 space-y-5">
              {group.logs.map((log) => (
                <article key={log.id} className="overflow-hidden rounded-2xl border bg-card">
                  {log.photos.length > 0 ? (
                    <div className={log.photos.length === 1 ? "grid" : "grid grid-cols-2 gap-0.5"}>
                      {log.photos.map((src, i) => {
                        const slideIndex = cursor++;
                        return (
                          <button
                            key={`${src}-${i}`}
                            type="button"
                            onClick={(e) => open(slideIndex, e.currentTarget)}
                            className={`relative block overflow-hidden bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary ${log.photos.length === 1 ? "aspect-[4/3]" : "aspect-square"}`}
                            aria-label={`Şəkli böyüt: ${log.summary.slice(0, 60)}`}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element -- token-scoped private files and external URLs; no optimizer */}
                            <img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className="h-full w-full object-cover transition-transform duration-300 hover:scale-[1.02]" />
                          </button>
                        );
                      })}
                    </div>
                  ) : null}
                  <div className="space-y-1 p-4">
                    {log.stageName ? <p className="text-xs font-medium text-primary">{log.stageName}</p> : null}
                    <p className="text-[15px] leading-relaxed">{log.summary}</p>
                  </div>
                </article>
              ))}
            </div>
          </section>
        ))}
      </div>
      {index !== null && slides[index] ? <Lightbox slides={slides} index={index} onIndex={setIndex} onClose={close} /> : null}
    </>
  );
}

function Lightbox({ slides, index, onIndex, onClose }: { slides: Slide[]; index: number; onIndex: (i: number) => void; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const touchX = useRef<number | null>(null);
  const count = slides.length;
  const go = useCallback((delta: number) => onIndex((index + delta + count) % count), [index, count, onIndex]);

  useEffect(() => {
    closeRef.current?.focus();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, onClose]);

  const slide = slides[index]!;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Şəkil qalereyası"
      className="fixed inset-0 z-50 flex flex-col bg-black/95 text-white"
      onTouchStart={(e) => (touchX.current = e.touches[0]?.clientX ?? null)}
      onTouchEnd={(e) => {
        const start = touchX.current;
        const end = e.changedTouches[0]?.clientX;
        touchX.current = null;
        if (start !== null && end !== undefined && Math.abs(end - start) > 50) go(end < start ? 1 : -1);
      }}
    >
      <div className="flex items-center justify-between px-4 py-3 text-sm">
        <span className="tabular text-white/70">
          {index + 1} / {count}
        </span>
        <button ref={closeRef} type="button" onClick={onClose} className="rounded-full p-2 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white" aria-label="Bağla">
          <X className="size-6" />
        </button>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center px-2" onClick={(e) => e.target === e.currentTarget && onClose()}>
        {/* eslint-disable-next-line @next/next/no-img-element -- see PhotoFeed */}
        <img key={slide.src} src={slide.src} alt={slide.caption} referrerPolicy="no-referrer" className="max-h-full max-w-full select-none object-contain" />
        {count > 1 ? (
          <>
            <button type="button" onClick={() => go(-1)} className="absolute left-2 top-1/2 hidden -translate-y-1/2 rounded-full bg-black/40 p-3 hover:bg-black/60 sm:block" aria-label="Əvvəlki şəkil">
              <ChevronLeft className="size-6" />
            </button>
            <button type="button" onClick={() => go(1)} className="absolute right-2 top-1/2 hidden -translate-y-1/2 rounded-full bg-black/40 p-3 hover:bg-black/60 sm:block" aria-label="Növbəti şəkil">
              <ChevronRight className="size-6" />
            </button>
          </>
        ) : null}
      </div>
      <p className="mx-auto max-w-2xl px-4 py-4 text-center text-sm text-white/85">{slide.caption}</p>
    </div>
  );
}
