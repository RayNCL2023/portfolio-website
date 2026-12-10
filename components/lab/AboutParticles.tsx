"use client";

import { useRef, useState } from "react";
import { profile } from "@/data/site.config";
import GridLines from "@/components/GridLines";
import SectionMarker from "@/components/SectionMarker";
import Reveal from "@/components/Reveal";
import Brackets from "@/components/Brackets";
import useStage from "./useStage";
import useStill from "./useStill";
import { ACCENT_EVENT, readAccent } from "./scroll";
import { cssVar, loadImage } from "./assets";

/**
 * FX 03 — Particle disintegration. The portrait is ~100k dots sampled
 * from the photo as a halftone. The cursor's path scatters them in the
 * accent colour; they drift back and cool to ink.
 */
export default function () {
  const holderRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const still = useStill();
  const [count, setCount] = useState<number | null>(null);

  useStage(
    holderRef,
    async (holder) => {
      const canvas = canvasRef.current;
      if (!canvas) return null;

      const [{ default: ParticlePortrait }, img] = await Promise.all([
        import("./gl/ParticlePortrait"),
        loadImage("/lab/portrait.png"),
      ]);

      const scratch = document.createElement("canvas");
      scratch.width = img.width;
      scratch.height = img.height;
      const ctx = scratch.getContext("2d", { willReadFrequently: true });
      if (!ctx) return null;
      ctx.drawImage(img, 0, 0);
      const data = ctx.getImageData(0, 0, img.width, img.height);

      const small = window.matchMedia("(max-width: 767px)").matches;
      const portrait = new ParticlePortrait(
        canvas,
        data,
        { ink: cssVar("--ink", "#0a0a0a"), accent: readAccent() },
        { density: small ? 1.1 : 0.78 }
      );
      setCount(portrait.particles);

      const onMove = (e: PointerEvent) => portrait.move(e.clientX, e.clientY);
      const onTouch = (e: TouchEvent) => {
        const t = e.touches[0];
        if (t) portrait.move(t.clientX, t.clientY);
      };
      const onLeave = () => portrait.leave();
      holder.addEventListener("pointermove", onMove);
      holder.addEventListener("pointerleave", onLeave);
      holder.addEventListener("touchmove", onTouch, { passive: true });

      const resize = new ResizeObserver(() => portrait.resize());
      resize.observe(holder);
      const onAccent = () => portrait.setAccent(readAccent());
      window.addEventListener(ACCENT_EVENT, onAccent);

      return {
        setActive: (active) => portrait.setActive(active),
        dispose: () => {
          holder.removeEventListener("pointermove", onMove);
          holder.removeEventListener("pointerleave", onLeave);
          holder.removeEventListener("touchmove", onTouch);
          window.removeEventListener(ACCENT_EVENT, onAccent);
          resize.disconnect();
          portrait.dispose();
        },
      };
    },
    { enabled: !still, rootMargin: "20% 0px" }
  );

  return (
    <section id="about" data-fx="particles" className="relative border-t border-rule py-[var(--section-y)]">
      <GridLines />

      <div className="shell relative grid grid-cols-1 items-center gap-x-[4rem] gap-y-[3rem] lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
        <div ref={holderRef} className="relative aspect-[332/309] w-full touch-pan-y">
          <Brackets size={12} inset={-10} />
          {still ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src="/lab/portrait.png"
              alt={`Portrait of ${profile.name}`}
              className="h-full w-full object-contain grayscale"
            />
          ) : (
            <canvas
              ref={canvasRef}
              role="img"
              aria-label={`Portrait of ${profile.name}, drawn in particles`}
              className="h-full w-full"
            />
          )}
          <p className="absolute -bottom-[2.25rem] left-0 flex w-full items-center justify-between label-sm text-ink-faint">
            <span>FIG. 01 — PORTRAIT</span>
            <span>{count ? `${count.toLocaleString("en-GB")} PARTICLES` : " "}</span>
          </p>
        </div>

        <div>
          <Reveal>
            <SectionMarker num="01" label="ABOUT" />
          </Reveal>
          <Reveal delay={80}>
            <p className="mt-[2rem] max-w-[36rem] body-lg text-ink-soft">{profile.bio}</p>
          </Reveal>
          <Reveal delay={160}>
            <p className="mt-[3rem] flex items-center gap-[0.75rem] label-sm text-ink-faint">
              LOC
              <span className="h-px w-[2rem] bg-rule-strong" />
              <span className="text-ink-muted">{profile.location}</span>
            </p>
          </Reveal>
          {!still && (
            <Reveal delay={220}>
              <p className="mt-[1.25rem] flex items-center gap-[0.75rem] label-sm text-ink-faint">
                <span className="h-[0.375rem] w-[0.375rem] rounded-full bg-accent" />
                Run your cursor through the portrait
              </p>
            </Reveal>
          )}
        </div>
      </div>
    </section>
  );
}
