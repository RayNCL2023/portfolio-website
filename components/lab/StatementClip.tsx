"use client";

import { useEffect, useRef, useState } from "react";
import { useInView, useMotionValueEvent, useScroll } from "motion/react";
import { captures } from "./assets";
import useStill from "./useStill";
import s from "./StatementClip.module.scss";

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

/**
 * FX 02 — Clip-path reveal. A one-pixel line draws down the middle of
 * the screen, then opens into a full-bleed reel of project captures.
 * The statement's words ride the mask's edges and are pushed out of
 * frame as it grows.
 */
export default function () {
  const ref = useRef<HTMLElement>(null);
  const windowRef = useRef<HTMLDivElement>(null);
  const mediaRef = useRef<HTMLDivElement>(null);
  const leftRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const rightRef = useRef<HTMLSpanElement>(null);
  const captionRef = useRef<HTMLDivElement>(null);
  const still = useStill();
  const inView = useInView(ref, { margin: "0px 0px 0px 0px" });
  const [frame, setFrame] = useState(0);

  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });

  const apply = (v: number) => {
    const line = easeOut(clamp(v / 0.14));
    const grow = easeInOut(clamp((v - 0.14) / 0.6));
    const caption = easeOut(clamp((v - 0.76) / 0.14));

    const height = 0.56 * line + 0.44 * grow;
    const top = ((1 - height) / 2) * 100;
    // The window is 2px wide until it starts to grow.
    const side = `calc((50% - 1px) * ${1 - grow})`;
    if (windowRef.current) {
      windowRef.current.style.clipPath = `inset(${top}% ${side} ${top}% ${side})`;
    }
    if (mediaRef.current) {
      mediaRef.current.style.transform = `scale(${1.28 - 0.28 * grow})`;
    }

    // Words sit on the mask's edges: half the window's width outward.
    const push = `calc(${grow} * 50vw)`;
    leftRefs.current.forEach((el) => {
      if (el) el.style.transform = `translate3d(calc(-1 * ${push}), 0, 0)`;
    });
    if (rightRef.current) rightRef.current.style.transform = `translate3d(${push}, 0, 0)`;

    if (captionRef.current) {
      captionRef.current.style.opacity = String(caption);
      captionRef.current.style.transform = `translate3d(0, ${(1 - caption) * 1.5}rem, 0)`;
    }
  };

  useMotionValueEvent(scrollYProgress, "change", (v) => {
    if (!still) apply(v);
  });

  useEffect(() => {
    if (still) return;
    apply(scrollYProgress.get());
    // apply only writes styles; it doesn't need to be a dependency.
  }, [still, scrollYProgress]);

  // The reel only plays while the section is on screen.
  useEffect(() => {
    if (!inView || still) return;
    const id = window.setInterval(() => setFrame((f) => (f + 1) % captures.length), 700);
    return () => window.clearInterval(id);
  }, [inView, still]);

  return (
    <section
      ref={ref}
      id="fx-clip"
      data-fx="clip"
      aria-label="Experiments that ship"
      className={`${s.section} ${still ? s.still : ""}`}
    >
      <div className={s.sticky}>
        <h2 aria-hidden className={s.words}>
          <span className={s.rowLeft}>
            <span ref={(el) => { leftRefs.current[0] = el; }} className={s.word}>
              Experiments
            </span>
          </span>
          <span className={s.rowRight}>
            <span ref={rightRef} className={s.word}>
              that
            </span>
          </span>
          <span className={s.rowLeft}>
            <span ref={(el) => { leftRefs.current[1] = el; }} className={s.word}>
              ship.
            </span>
          </span>
        </h2>

        <div ref={windowRef} className={s.window}>
          <div ref={mediaRef} className={s.media}>
            {captures.map((capture, i) => (
              // Pre-sized WebP from public/; next/image isn't used on this site.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={capture.src}
                src={capture.src}
                alt=""
                loading="lazy"
                decoding="async"
                className={s.frame}
                style={{ opacity: i === frame ? 1 : 0 }}
              />
            ))}
          </div>
          <div className={s.shade} />

          <div ref={captionRef} className={s.caption}>
            <p className="label-sm text-[rgba(247,246,243,0.6)]">
              {String((frame % captures.length) + 1).padStart(2, "0")} / {String(captures.length).padStart(2, "0")}
              <span className="mx-[0.75rem] opacity-50">/</span>
              {captures[frame].project.title.split(":")[0]}
            </p>
            <p className={s.captionText}>
              Six projects, from ICU early warnings to AI rap battles.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
