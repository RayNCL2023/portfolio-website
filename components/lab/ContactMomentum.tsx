"use client";

import { useEffect, useRef, useState } from "react";
import useStage from "./useStage";
import useStill from "./useStill";
import { ACCENT_EVENT, readAccent } from "./scroll";
import type MomentumField from "./gl/MomentumField";
import s from "./ContactMomentum.module.scss";

const ORDER = ["signal", "electric", "cobalt"] as const;
type Accent = (typeof ORDER)[number];

function nextAccent(): Accent {
  const html = document.documentElement;
  const current = (html.dataset.accent ?? "signal") as Accent;
  const next = ORDER[(ORDER.indexOf(current) + 1) % ORDER.length];
  html.dataset.accent = next;
  window.dispatchEvent(new Event(ACCENT_EVENT));
  return next;
}

/**
 * FX 10 — Object click momentum, as the run-up to the contact form.
 * Shove the pile with your cursor; every click knocks it apart and
 * re-skins the whole site in its next accent.
 */
export default function () {
  const ref = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fieldRef = useRef<MomentumField | null>(null);
  const [accent, setAccent] = useState<Accent>("signal");
  const still = useStill();

  // The layout starts on "signal"; put back whatever it was on the way out.
  useEffect(() => {
    const html = document.documentElement;
    const original = html.dataset.accent;
    return () => {
      if (original) html.dataset.accent = original;
      else delete html.dataset.accent;
    };
  }, []);

  useStage(
    ref,
    async (host) => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const { default: Field } = await import("./gl/MomentumField");
      const small = window.matchMedia("(max-width: 767px)").matches;
      const field = new Field(canvas, readAccent(), small ? 18 : 30);
      fieldRef.current = field;

      const onMove = (e: PointerEvent) => field.move(e.clientX, e.clientY);
      const onLeave = () => field.leave();
      const onAccent = () => {
        field.setAccent(readAccent());
        field.reroll(0.3);
      };
      host.addEventListener("pointermove", onMove, { passive: true });
      host.addEventListener("pointerleave", onLeave);
      window.addEventListener(ACCENT_EVENT, onAccent);
      const ro = new ResizeObserver(() => field.resize());
      ro.observe(host);

      return {
        setActive: (on) => field.setActive(on),
        dispose: () => {
          host.removeEventListener("pointermove", onMove);
          host.removeEventListener("pointerleave", onLeave);
          window.removeEventListener(ACCENT_EVENT, onAccent);
          ro.disconnect();
          fieldRef.current = null;
          field.dispose();
        },
      };
    },
    { enabled: !still, rootMargin: "0px" }
  );

  const onPointerDown = (e: React.PointerEvent) => {
    if (still || e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button")) return;
    fieldRef.current?.knock(e.clientX, e.clientY);
    setAccent(nextAccent());
  };

  return (
    <section
      ref={ref}
      id="fx-momentum"
      data-fx="momentum"
      aria-labelledby="momentum-title"
      onPointerDown={onPointerDown}
      className={`${s.section} ${still ? s.still : ""} border-t border-rule`}
    >
      {!still && <canvas ref={canvasRef} aria-hidden className={s.canvas} />}

      <div className={`${s.overlay} shell`}>
        <div className="max-w-[24rem]">
          <h2 id="momentum-title" className="display-3 text-ink">
            Before you write, knock these around.
          </h2>
          <p className="mt-[0.75rem] body-base text-ink-muted">
            {still
              ? "Each press of the button below tries the site in a new accent."
              : "Shove them around. Every click or tap scatters them and tries the whole site in a new accent."}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-[1rem]">
          <p className="flex items-center gap-[0.75rem] label-sm text-ink-muted" aria-live="polite">
            <span aria-hidden className={s.swatch} />
            Accent: <span className="text-ink">{accent}</span>
          </p>
          <button type="button" className={`${s.button} label-sm`} onClick={() => setAccent(nextAccent())}>
            Try the next accent
          </button>
        </div>
      </div>
    </section>
  );
}
