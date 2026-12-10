"use client";

import { useRef } from "react";
import { profile } from "@/data/site.config";
import GridLines from "@/components/GridLines";
import useStage from "./useStage";
import useStill from "./useStill";
import { ACCENT_EVENT, hexToRgb, readAccent } from "./scroll";
import { cssVar } from "./assets";
import s from "./HeroLiquid.module.scss";

const enter = (name: string, delay: number, duration = 700) => ({
  animation: `${name} ${duration}ms var(--ease) ${delay}ms both`,
});

/**
 * FX 01 — Liquid cursor reveal. The paper is a fluid surface; the cursor
 * washes it away to show a wall of project captures underneath, then the
 * paper flows back. Text is difference-blended so it stays legible on
 * both sides of the edge.
 */
export default function () {
  const sectionRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const still = useStill();

  useStage(
    sectionRef,
    async (section) => {
      const canvas = canvasRef.current;
      if (!canvas) return null;

      const [{ default: FluidReveal }, { default: buildUnderWall }] = await Promise.all([
        import("./gl/FluidReveal"),
        import("./gl/underWall"),
        document.fonts.ready,
      ]).then(([a, b]) => [a, b] as const);

      const size = () => {
        const rect = section.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        return {
          width: Math.max(2, Math.round(rect.width * dpr)),
          height: Math.max(2, Math.round(rect.height * dpr)),
        };
      };

      let { width, height } = size();
      canvas.width = width;
      canvas.height = height;
      const under = await buildUnderWall(width, height, readAccent());
      const fluid = new FluidReveal(canvas, under, {
        paper: hexToRgb(cssVar("--paper", "#f7f6f3")),
        accent: hexToRgb(readAccent()),
      });
      fluid.intro(0.9);

      const track = (clientX: number, clientY: number) => {
        const rect = section.getBoundingClientRect();
        const x = (clientX - rect.left) / rect.width;
        const y = 1 - (clientY - rect.top) / rect.height;
        if (x < 0 || x > 1 || y < 0 || y > 1) return;
        fluid.move(x, y);
      };
      const onMove = (e: PointerEvent) => track(e.clientX, e.clientY);
      // Touch pointers get cancelled once the page starts panning; touch
      // events keep firing, so a finger can paint while it scrolls.
      const onTouch = (e: TouchEvent) => {
        const touch = e.touches[0];
        if (touch) track(touch.clientX, touch.clientY);
      };
      window.addEventListener("pointermove", onMove, { passive: true });
      window.addEventListener("touchmove", onTouch, { passive: true });

      let rebuild = 0;
      const resizeObserver = new ResizeObserver(() => {
        window.clearTimeout(rebuild);
        rebuild = window.setTimeout(async () => {
          const next = size();
          if (Math.abs(next.width - width) < 4 && Math.abs(next.height - height) < 4) return;
          ({ width, height } = next);
          canvas.width = width;
          canvas.height = height;
          fluid.setUnder(await buildUnderWall(width, height, readAccent()));
          fluid.resize();
        }, 180);
      });
      resizeObserver.observe(section);

      const onAccent = async () => {
        fluid.setColors({ accent: hexToRgb(readAccent()) });
        fluid.setUnder(await buildUnderWall(width, height, readAccent()));
      };
      window.addEventListener(ACCENT_EVENT, onAccent);

      return {
        setActive: (active) => fluid.setActive(active),
        dispose: () => {
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("touchmove", onTouch);
          window.removeEventListener(ACCENT_EVENT, onAccent);
          resizeObserver.disconnect();
          window.clearTimeout(rebuild);
          fluid.dispose();
        },
      };
    },
    { enabled: !still, rootMargin: "0px" }
  );

  const [first, ...rest] = profile.name.split(" ");

  return (
    <section
      ref={sectionRef}
      id="top"
      data-fx="liquid"
      className={`${s.hero} relative flex min-h-svh flex-col overflow-hidden`}
    >
      <canvas ref={canvasRef} aria-hidden className={s.canvas} />
      <GridLines />

      <div className="shell relative flex flex-1 flex-col justify-center pt-[8rem] pb-[3rem]">
        <p
          style={enter("rise", 80, 600)}
          className={`${s.muted} flex items-center gap-[0.65rem] font-mono text-[0.6875rem] font-medium tracking-[0.06em]`}
        >
          <span
            className="inline-block h-[0.375rem] w-[0.375rem] rounded-full bg-white"
            style={{ animation: "signal-pulse 2.4s var(--ease) infinite" }}
          />
          {profile.status}
        </p>

        <h1 className={`${s.ink} ${s.name} mt-[1.75rem]`}>
          {[first, rest.join(" ")].map((line, i) => (
            <span
              key={line}
              className="block will-change-[clip-path,transform]"
              style={enter("mask-up", 200 + i * 110, 900)}
            >
              {line}
            </span>
          ))}
        </h1>

        <div className="mt-[2.5rem] grid grid-cols-1 items-end gap-[2rem] lg:grid-cols-[minmax(0,1fr)_auto]">
          <div>
            <p
              style={enter("rise", 560, 650)}
              className={`${s.soft} font-mono text-[0.8125rem] leading-relaxed tracking-[0.01em] sm:text-[0.875rem]`}
            >
              {profile.role}
            </p>
            <p
              style={enter("rise", 660, 650)}
              className={`${s.muted} mt-[1.25rem] max-w-[34rem] body-lg`}
            >
              {profile.tagline}
            </p>
          </div>

          {/* Each link animates on its own: an animated wrapper would isolate
              the blended link from the canvas behind it. */}
          <div className="flex flex-wrap items-center gap-x-[2rem] gap-y-[1rem]">
            <a
              href="#projects"
              style={enter("pop-in", 820, 550)}
              className="group inline-flex items-center gap-[0.75rem] bg-accent px-[1.75rem] py-[0.875rem] label text-accent-ink transition-transform duration-200 ease-[var(--ease)] hover:scale-[1.02] active:scale-[0.99]"
            >
              View projects
              <span className="transition-transform duration-300 ease-[var(--ease)] group-hover:translate-x-[0.25rem]">→</span>
            </a>
            <a
              href="#contact"
              style={enter("pop-in", 880, 550)}
              className={`${s.soft} label transition-opacity duration-200 hover:opacity-70`}
            >
              Get in touch
            </a>
          </div>
        </div>
      </div>

      <div className="relative border-t border-rule">
        <div className="shell flex flex-wrap items-center justify-between gap-x-[2rem] gap-y-[0.75rem] py-[1.25rem] label-sm">
          <span style={enter("rise", 940, 700)} className={s.muted}>
            LOC <span className="mx-[0.5rem] opacity-50">/</span>
            {profile.location}
          </span>
          {!still && (
            <span style={enter("rise", 1000, 700)} className={`${s.muted} ${s.hint}`}>
              <span className="hidden sm:inline">Move your cursor to see the work underneath</span>
              <span className="sm:hidden">Drag to see the work underneath</span>
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
