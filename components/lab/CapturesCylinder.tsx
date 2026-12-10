"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useScroll } from "motion/react";
import { projects } from "@/data/site.config";
import SectionMarker from "@/components/SectionMarker";
import { projectAnchor } from "./assets";
import { Loop } from "./useStage";
import useStill from "./useStill";
import s from "./CapturesCylinder.module.scss";

type Screen = {
  key: string;
  projectIndex: number;
  title: string;
  src?: string;
  frame: number;
  frameCount: number;
};

// Every capture in project order; projects without media get one
// typeset screen so all six are on the drum.
const screens: Screen[] = projects.flatMap((project, projectIndex) => {
  const title = project.title.split(":")[0];
  const frames = project.media?.frames;
  if (!frames?.length) {
    return [{ key: `title-${projectIndex}`, projectIndex, title, frame: 0, frameCount: 1 }];
  }
  return frames.map((src, frame) => ({ key: src, projectIndex, title, src, frame, frameCount: frames.length }));
});

const N = screens.length;
const STEP = 360 / N;
const GAP = 0.06; // gap between cards as a fraction of card width
const pad = (n: number) => String(n).padStart(2, "0");
const mod = (a: number, n: number) => ((a % n) + n) % n;

/**
 * FX 07 — Cylinder carousel. Every screen from the projects, wrapped
 * around a giant tilted drum. Scrolling turns it; you can also grab it
 * and throw it. Hover lifts a screen off the drum, and clicking one
 * jumps to its project.
 */
export default function () {
  const ref = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const drumRef = useRef<HTMLDivElement>(null);
  const still = useStill();
  const [front, setFront] = useState(0);
  const motion = useRef({ radius: 0, drag: 0, velocity: 0, target: null as number | null, moved: 0 });

  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });

  // Radius from the rendered card width, so the drum closes exactly.
  useLayoutEffect(() => {
    const drum = drumRef.current;
    if (!drum || still) return;
    const measure = () => {
      const w = drum.offsetWidth;
      const radius = (N * w * (1 + GAP)) / (2 * Math.PI);
      motion.current.radius = radius;
      drum.style.setProperty("--r", `${radius.toFixed(1)}px`);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(drum);
    return () => ro.disconnect();
  }, [still]);

  // Animation loop, only while the section is on screen.
  useEffect(() => {
    const section = ref.current;
    const drum = drumRef.current;
    if (!section || !drum || still) return;

    let shown = -1;
    const m = motion.current;
    const loop = new Loop((dt) => {
      // A focused card pulls the drum round to face it.
      if (m.target !== null) {
        const delta = m.target - m.drag;
        m.drag += delta * (1 - Math.exp(-dt * 7));
        if (Math.abs(delta) < 0.05) m.target = null;
      } else if (Math.abs(m.velocity) > 0.01) {
        m.drag += m.velocity * dt;
        m.velocity *= Math.exp(-dt * 2.6);
      }

      const angle = -scrollYProgress.get() * 330 + m.drag;
      drum.style.transform = `translateZ(calc(var(--r) * -1)) rotateX(-11deg) rotateZ(-7deg) rotateY(${angle.toFixed(3)}deg)`;

      const index = mod(Math.round(-angle / STEP), N);
      if (index !== shown) {
        shown = index;
        setFront(index);
      }
    });

    const io = new IntersectionObserver(([entry]) => loop.set(entry.isIntersecting));
    io.observe(section);
    return () => {
      io.disconnect();
      loop.stop();
    };
  }, [still, scrollYProgress]);

  // Drag with inertia. Pointer travel of one card width turns one card.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || still) return;
    const m = motion.current;
    let pointer: number | null = null;
    let lastX = 0;
    let lastT = 0;

    const degPerPx = () => {
      const w = drumRef.current?.offsetWidth ?? 300;
      return STEP / (w * (1 + GAP));
    };

    const down = (e: PointerEvent) => {
      if (e.button !== 0) return;
      pointer = e.pointerId;
      lastX = e.clientX;
      lastT = performance.now();
      m.velocity = 0;
      m.target = null;
      m.moved = 0;
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      const now = performance.now();
      const dx = e.clientX - lastX;
      const dt = Math.max(1, now - lastT) / 1000;
      m.moved += Math.abs(dx);
      if (m.moved > 6 && !stage.hasPointerCapture(e.pointerId)) {
        stage.setPointerCapture(e.pointerId);
        stage.dataset.dragging = "true";
      }
      const d = dx * degPerPx();
      m.drag += d;
      m.velocity = m.velocity * 0.6 + (d / dt) * 0.4;
      lastX = e.clientX;
      lastT = now;
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      pointer = null;
      stage.dataset.dragging = "false";
      // A pause before release means no throw.
      if (performance.now() - lastT > 90) m.velocity = 0;
      m.velocity = Math.max(-240, Math.min(240, m.velocity));
    };
    // Swallow the click that ends a drag, so a throw never opens a project.
    const click = (e: MouseEvent) => {
      if (m.moved > 6) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    stage.addEventListener("pointerdown", down);
    stage.addEventListener("pointermove", move);
    stage.addEventListener("pointerup", up);
    stage.addEventListener("pointercancel", up);
    stage.addEventListener("click", click, true);
    return () => {
      stage.removeEventListener("pointerdown", down);
      stage.removeEventListener("pointermove", move);
      stage.removeEventListener("pointerup", up);
      stage.removeEventListener("pointercancel", up);
      stage.removeEventListener("click", click, true);
    };
  }, [still]);

  // Keyboard: tabbing onto a screen turns the drum to face it.
  const onFocus = (i: number) => {
    if (still) return;
    const m = motion.current;
    const base = -scrollYProgress.get() * 330;
    // Nearest equivalent drag value that brings card i to the front.
    const want = -i * STEP - base;
    const turns = Math.round((m.drag - want) / 360);
    m.target = want + turns * 360;
    m.velocity = 0;
  };

  const current = screens[front];

  return (
    <section
      ref={ref}
      id="fx-cylinder"
      data-fx="cylinder"
      aria-labelledby="captures-title"
      className={`${s.section} ${still ? s.still : ""}`}
    >
      <div className={s.sticky}>
        <div className={`${s.head} shell`}>
          <SectionMarker num="02.1" label="CAPTURES" />
          <h2 id="captures-title" className="mt-[1.5rem] display-2 text-ink">
            Every screen, one reel
          </h2>
          <p className="mt-[1rem] max-w-[26rem] body-base text-ink-muted">
            {still
              ? "Every screenshot from the projects above. Open one to jump to its project."
              : "Scroll or drag to spin it. Click a screen to jump to its project."}
          </p>
        </div>

        <div ref={stageRef} className={s.stage} data-dragging="false">
          <div ref={drumRef} className={s.drum}>
            {screens.map((screen, i) => (
              <a
                key={screen.key}
                href={`#${projectAnchor(screen.projectIndex)}`}
                draggable={false}
                onFocus={() => onFocus(i)}
                aria-label={`${screen.title}${screen.frameCount > 1 ? `, screen ${screen.frame + 1} of ${screen.frameCount}` : ""}`}
                className={s.card}
                style={still ? undefined : { transform: `rotateY(${(i * STEP).toFixed(4)}deg) translateZ(var(--r))` }}
              >
                <span className={s.lift}>
                  {screen.src ? (
                    <span className={`${s.face} ${s.front}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={screen.src} alt="" loading="lazy" decoding="async" draggable={false} />
                    </span>
                  ) : (
                    <span className={`${s.face} ${s.front} ${s.titleFace}`}>
                      <span className="label-sm text-[rgba(247,246,243,0.55)]">PRJ {pad(screen.projectIndex + 1)}</span>
                      <span className={s.titleText}>{screen.title}</span>
                    </span>
                  )}
                  <span aria-hidden className={`${s.face} ${s.back}`}>
                    <span className="label-sm">PRJ {pad(screen.projectIndex + 1)}</span>
                    <span className={s.backTitle}>{screen.title}</span>
                  </span>
                </span>
              </a>
            ))}
          </div>
        </div>

        <div aria-hidden className={`${s.readout} shell flex items-end justify-between gap-[1.5rem]`}>
          <p className="label-sm text-ink-faint">
            <span className="text-accent">{pad(front + 1)}</span> / {pad(N)}
          </p>
          <p className="label-sm text-ink-soft text-center">
            {current.title}
            {current.frameCount > 1 && (
              <span className="text-ink-faint">
                {"  "}
                {pad(current.frame + 1)}/{pad(current.frameCount)}
              </span>
            )}
          </p>
          <p className="label-sm text-ink-faint">DRAG</p>
        </div>
      </div>
    </section>
  );
}
