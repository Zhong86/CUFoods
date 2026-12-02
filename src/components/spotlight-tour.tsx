"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

export interface TourStep {
  /** `data-tour` value of the element to spotlight; none = a centered card */
  target?: string;
  title: string;
  body: string;
}

const PAD = 8; // spotlight padding around the target
const GAP = 12; // space between spotlight and card
const CARD_W = 320;

/**
 * Shades the page and spotlights one part at a time, with a card explaining it.
 * Steps whose target isn't on the page when it opens are skipped.
 */
export function SpotlightTour({ steps: allSteps, open, onFinish }: { steps: TourStep[]; open: boolean; onFinish: () => void }) {
  const [steps, setSteps] = useState<TourStep[]>([]);
  const [index, setIndex] = useState(0);
  // tagged with its target, so a stale rect never spotlights the wrong step
  const [rect, setRect] = useState<{ target: string; box: DOMRect } | null>(null);
  const [cardHeight, setCardHeight] = useState(200);
  // read when scrolling to a step, without re-scrolling each time the card resizes
  const cardHeightRef = useRef(200);
  const cardRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    // a frame later, so the page's targets are laid out
    const frame = requestAnimationFrame(() => {
      setSteps(allSteps.filter((s) => !s.target || document.querySelector(`[data-tour="${s.target}"]`)));
      setIndex(0);
    });
    return () => {
      cancelAnimationFrame(frame);
      setSteps([]);
    };
  }, [open, allSteps]);

  const step = open ? steps[index] : undefined;
  // the card exists only once the steps are picked, a frame after opening
  const showing = Boolean(step);
  const finish = onFinish;

  const go = useCallback(
    (delta: number) => {
      const next = index + delta;
      if (next >= steps.length) finish();
      else if (next >= 0) setIndex(next);
    },
    [index, steps.length, finish],
  );

  // follow the target through scrolling, resizing and layout shifts
  useLayoutEffect(() => {
    const target = step?.target;
    const el = target && document.querySelector<HTMLElement>(`[data-tour="${target}"]`);
    if (!el) return;
    const header = document.querySelector("header");
    if (header?.contains(el)) {
      // the sticky navbar never scrolls away; only bring the link into view on phones
      el.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
    } else {
      // center the target and its card (below it) in the space under the navbar; if
      // they don't fit together, put the target just under the navbar. The browser
      // stops at the page's end, so a step near the bottom never scrolls into blank space.
      const navbar = header?.offsetHeight ?? 0;
      const room = window.innerHeight - navbar;
      const box = el.getBoundingClientRect();
      const block = box.height + PAD * 2 + GAP + cardHeightRef.current;
      const offset = block < room ? (room - block) / 2 : 0;
      window.scrollTo({ top: window.scrollY + box.top - PAD - navbar - offset, behavior: "smooth" });
    }
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setRect({ target, box: el.getBoundingClientRect() }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    window.addEventListener("scroll", measure, true);
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("scroll", measure, true);
      window.removeEventListener("resize", measure);
    };
  }, [step]);

  // the card is placed above or below the target, so it needs its own height
  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    const observer = new ResizeObserver(() => {
      cardHeightRef.current = card.offsetHeight;
      setCardHeight(card.offsetHeight);
    });
    observer.observe(card);
    return () => observer.disconnect();
  }, [showing]);

  // the tour moves the page itself; hand scrolling would only slide away from the step
  useEffect(() => {
    if (!open) return;
    const { style } = document.documentElement;
    const before = style.overflow;
    style.overflow = "hidden";
    return () => {
      style.overflow = before;
    };
  }, [open]);

  useEffect(() => {
    if (!showing) return;
    nextRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
      else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [showing, index, go, finish]);

  if (!step) return null;

  const last = index === steps.length - 1;
  const box = step.target && rect?.target === step.target ? rect.box : null;
  const hole = box && {
    top: box.top - PAD,
    left: box.left - PAD,
    width: box.width + PAD * 2,
    height: box.height + PAD * 2,
  };

  // on <body>: a parent with a backdrop blur (the navbar) would trap a fixed overlay
  return createPortal(
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      {/* blocks clicks on the page while the tour runs */}
      <div className="absolute inset-0" onClick={(e) => e.stopPropagation()} />
      {hole ? (
        <div
          aria-hidden
          className="pointer-events-none absolute rounded-2xl ring-2 ring-brand-300 transition-all duration-300 ease-out"
          style={{ ...hole, boxShadow: "0 0 0 9999px rgb(15 23 42 / 0.6)" }}
        />
      ) : (
        <div aria-hidden className="absolute inset-0 bg-slate-900/60 backdrop-blur-[2px]" />
      )}

      <div
        ref={cardRef}
        className="card absolute p-5 transition-all duration-300 ease-out"
        style={cardPosition(hole, cardHeight)}
      >
        <button
          type="button"
          onClick={finish}
          aria-label="Tutup panduan"
          className="absolute top-3 right-3 grid size-7 place-items-center rounded-full text-muted hover:bg-zinc-100"
        >
          <X className="size-4" />
        </button>
        <p className="text-xs font-semibold text-brand-600">
          {index + 1} dari {steps.length}
        </p>
        <h2 id="tour-title" className="mt-1 pr-6 text-lg font-semibold">
          {step.title}
        </h2>
        <p className="mt-1 text-sm text-muted">{step.body}</p>

        <div className="mt-4 flex items-center gap-2">
          <div className="flex flex-1 gap-1" aria-hidden>
            {steps.map((s, i) => (
              <span
                key={s.title}
                className={`h-1.5 rounded-full transition-all ${i === index ? "w-4 bg-brand-500" : "w-1.5 bg-brand-100"}`}
              />
            ))}
          </div>
          {index === 0 ? (
            <button type="button" onClick={finish} className="rounded-xl px-3 py-2 text-sm text-muted hover:bg-zinc-50">
              Lewati
            </button>
          ) : (
            <button
              type="button"
              onClick={() => go(-1)}
              className="rounded-xl border border-line px-3 py-2 text-sm font-semibold hover:bg-zinc-50"
            >
              Kembali
            </button>
          )}
          <button
            ref={nextRef}
            type="button"
            onClick={() => go(1)}
            className="rounded-xl bg-brand-500 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-600"
          >
            {last ? "Mulai" : index === 0 ? "Ayo" : "Lanjut"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// below the spotlight if it fits, else above, else centered; always inside the viewport
function cardPosition(
  hole: { top: number; left: number; width: number; height: number } | null,
  cardHeight: number,
): React.CSSProperties {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(CARD_W, vw - 32);
  if (!hole) return { width, left: (vw - width) / 2, top: Math.max(16, (vh - cardHeight) / 2) };

  const left = Math.min(Math.max(16, hole.left + hole.width / 2 - width / 2), vw - width - 16);
  const below = hole.top + hole.height + GAP;
  const above = hole.top - GAP - cardHeight;
  const top =
    below + cardHeight <= vh - 16 ? below : above >= 16 ? above : Math.max(16, vh - cardHeight - 16);
  return { width, left, top };
}
