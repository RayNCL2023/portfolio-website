"use client";

import { useEffect, useRef } from "react";
import { useMotionValueEvent, useScroll } from "motion/react";
import useStage from "./useStage";
import useStill from "./useStill";
import { ACCENT_EVENT, readAccent } from "./scroll";
import { screenAtlas } from "./assets";
import type TunnelWarp from "./gl/TunnelWarp";
import s from "./TunnelWarp.module.scss";

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

/**
 * FX 09 — Hyperspace tunnel, the trip from the work to the contact
 * section. The speed of your scroll sets the warp factor.
 */
export default function () {
  const ref = useRef<HTMLElement>(null);
  const stickyRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);
  const firstRef = useRef<HTMLParagraphElement>(null);
  const secondRef = useRef<HTMLParagraphElement>(null);
  const exitRef = useRef<HTMLDivElement>(null);
  const warpRef = useRef<HTMLSpanElement>(null);
  const fillRef = useRef<HTMLSpanElement>(null);
  const tunnelRef = useRef<TunnelWarp | null>(null);
  const still = useStill();

  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });

  const apply = (p: number) => {
    tunnelRef.current?.setProgress(p);

    const first = 1 - seg(p, 0.1, 0.22);
    if (firstRef.current) {
      firstRef.current.style.opacity = first.toFixed(3);
      firstRef.current.style.transform = `scale(${(1 + (1 - first) * 0.6).toFixed(4)})`;
    }
    const inn = easeOut(seg(p, 0.5, 0.64));
    const out = seg(p, 0.78, 0.88);
    if (secondRef.current) {
      secondRef.current.style.opacity = (inn * (1 - out)).toFixed(3);
      secondRef.current.style.transform = `scale(${(0.7 + inn * 0.3 + out * 0.9).toFixed(4)})`;
    }

    const near = seg(p, 0.6, 0.97);
    if (glowRef.current) {
      glowRef.current.style.transform = `scale(${(1 + near * near * 9).toFixed(3)})`;
      glowRef.current.style.opacity = (0.55 + near * 0.45).toFixed(3);
    }
    if (exitRef.current) exitRef.current.style.opacity = seg(p, 0.86, 0.985).toFixed(3);
    if (fillRef.current) fillRef.current.style.transform = `scaleX(${clamp(p).toFixed(4)})`;
  };

  useMotionValueEvent(scrollYProgress, "change", (p) => {
    if (!still) apply(p);
  });

  useEffect(() => {
    if (!still) apply(scrollYProgress.get());
    // apply only writes styles.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [still]);

  useStage(
    stickyRef,
    async (host) => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      await document.fonts.ready;
      const [{ default: Tunnel }, atlas] = await Promise.all([import("./gl/TunnelWarp"), screenAtlas()]);

      let shown = "";
      const tunnel = new Tunnel(canvas, atlas, readAccent(), (warp) => {
        const text = (warp * 9.9).toFixed(1);
        if (text === shown || !warpRef.current) return;
        shown = text;
        warpRef.current.textContent = text;
      });
      tunnelRef.current = tunnel;
      tunnel.setProgress(scrollYProgress.get());

      const ro = new ResizeObserver(() => tunnel.resize());
      ro.observe(host);
      const onAccent = () => tunnel.setAccent(readAccent());
      window.addEventListener(ACCENT_EVENT, onAccent);

      return {
        setActive: (on) => tunnel.setActive(on),
        dispose: () => {
          ro.disconnect();
          window.removeEventListener(ACCENT_EVENT, onAccent);
          tunnelRef.current = null;
          tunnel.dispose();
        },
      };
    },
    { enabled: !still, rootMargin: "0px" }
  );

  return (
    <section
      ref={ref}
      id="fx-tunnel"
      data-fx="tunnel"
      aria-label="Next stop"
      className={`${s.section} ${still ? s.still : ""}`}
    >
      <div ref={stickyRef} className={s.sticky}>
        {!still && <canvas ref={canvasRef} aria-hidden className={s.canvas} />}
        <div ref={glowRef} aria-hidden className={s.glow} />
        <div aria-hidden className={s.vignette} />

        <div className={s.copy}>
          <p ref={firstRef} className={`${s.line} ${s.small}`}>
            That&rsquo;s the work so far.
          </p>
          <p ref={secondRef} className={s.line} style={still ? undefined : { opacity: 0 }}>
            Next stop: yours.
          </p>
        </div>

        <div aria-hidden className={`${s.readout} shell flex items-center justify-between gap-[1.5rem]`}>
          <p className="label-sm text-[rgba(247,246,243,0.55)]">
            WARP <span ref={warpRef} className="text-paper">0.0</span>
          </p>
          <span className={s.track}>
            <span ref={fillRef} className={s.fill} />
          </span>
          <p className="label-sm text-[rgba(247,246,243,0.55)]">03 CONTACT</p>
        </div>

        <div ref={exitRef} aria-hidden className={s.exit} />
      </div>
    </section>
  );
}
