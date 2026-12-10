"use client";

import { useEffect, useRef, useState } from "react";
import s from "./FxHud.module.scss";

type Effect = { id: string; name: string; hint: string; after?: string; href: string };

// Page order. `id` matches the section's data-fx value.
const EFFECTS: Effect[] = [
  { id: "liquid", name: "Liquid cursor reveal", hint: "Move your cursor over the hero", after: "landonorris.com", href: "#top" },
  { id: "clip", name: "Clip-path reveal", hint: "Scroll to open the window", after: "Outpace Studios", href: "#fx-clip" },
  { id: "particles", name: "Particle disintegration", hint: "Run your cursor through the portrait", after: "igloo.inc", href: "#about" },
  { id: "flythrough", name: "3D page flythrough", hint: "Keep scrolling to fly along the page", after: "Shopify Editions", href: "#fx-flythrough" },
  { id: "genie", name: "Genie scroll", hint: "Scroll fast, then stop", after: "Synchronized Studio", href: "#projects" },
  { id: "flip", name: "3D product flip", hint: "Watch the device as you scroll", after: "Mana", href: "#projects" },
  { id: "cylinder", name: "Cylinder carousel", hint: "Scroll or drag the drum", href: "#fx-cylinder" },
  { id: "build", name: "Agentic build", hint: "Scroll to watch the agents work", href: "#fx-build" },
  { id: "tunnel", name: "Hyperspace tunnel", hint: "Scroll faster for more warp", href: "#fx-tunnel" },
  { id: "momentum", name: "Object click momentum", hint: "Click the pile", after: "Lusion", href: "#fx-momentum" },
];

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Fixed readout naming the effect in the middle of the screen, which
 * opens into an index of all ten.
 */
export default function () {
  const [active, setActive] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sections = Array.from(document.querySelectorAll<HTMLElement>("[data-fx]"));
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          setActive((entry.target as HTMLElement).dataset.fx?.split(" ") ?? []);
        });
      },
      { rootMargin: "-45% 0px -45% 0px" }
    );
    sections.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  const current = EFFECTS.filter((e) => active.includes(e.id));
  const numbers = current.map((e) => pad(EFFECTS.indexOf(e) + 1));

  return (
    <div ref={rootRef} className={s.hud}>
      {open && (
        <nav id="fx-index" aria-label="Effects on this page" className={s.panel}>
          {EFFECTS.map((effect, i) => (
            <a
              key={effect.id}
              href={effect.href}
              onClick={() => setOpen(false)}
              aria-current={active.includes(effect.id) ? "true" : undefined}
              className={s.item}
            >
              <span className={`${s.itemNum} label-sm`}>{pad(i + 1)}</span>
              <span className={s.itemName}>{effect.name}</span>
              <span className="label-sm text-ink-faint">{effect.after ? `after ${effect.after}` : "original take"}</span>
            </a>
          ))}
        </nav>
      )}

      <button
        type="button"
        aria-expanded={open}
        aria-controls="fx-index"
        onClick={() => setOpen((o) => !o)}
        className={s.bar}
      >
        <span className={`${s.count} label-sm`}>
          <span className="text-accent">FX {numbers.length ? numbers.join("+") : "--"}</span>
          <span className="text-ink-faint"> / {EFFECTS.length}</span>
        </span>
        <span className={s.text}>
          <span className={s.name}>{current.length ? current.map((e) => e.name).join(" + ") : "Ten web effects"}</span>
          <span className={`${s.hint} label-sm text-ink-faint`}>
            {current.length ? current[0].hint : "Open the index"}
          </span>
        </span>
        <span aria-hidden className={s.toggle}>
          <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.25">
            <path d="M8 3v10M3 8h10" />
          </svg>
        </span>
      </button>
    </div>
  );
}
