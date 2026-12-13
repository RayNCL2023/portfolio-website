"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { useMotionValueEvent, useScroll } from "motion/react";
import { skills } from "@/data/site.config";
import SectionMarker from "@/components/SectionMarker";
import Brackets from "@/components/Brackets";
import useStill from "./useStill";
import s from "./SkillsFlythrough.module.scss";

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const pad = (n: number) => String(n).padStart(2, "0");

// Footprint and height in rem. Heights vary for skyline rhythm only;
// they don't encode anything.
const CUBE = 6.5;
const HEIGHTS = [9, 14, 6.5, 17, 11, 7.5, 15, 10];

function Cube({ height, label, style }: { height: number; label?: string; style: React.CSSProperties }) {
  const size = `${CUBE}rem`;
  const h = `${height}rem`;
  return (
    <div aria-hidden className={s.cube} style={{ width: size, height: size, ...style }}>
      <div className={s.face} style={{ left: 0, top: `-${h}`, width: size, height: h, transformOrigin: "bottom", transform: "rotateX(-90deg)" }} />
      <div className={s.face} style={{ top: 0, left: `-${h}`, width: h, height: size, transformOrigin: "right", transform: "rotateY(90deg)" }} />
      <div className={s.face} style={{ top: 0, left: size, width: h, height: size, transformOrigin: "left", transform: "rotateY(-90deg)" }} />
      <div className={s.face} style={{ left: 0, top: `calc(${size} - ${h})`, width: size, height: h, transformOrigin: "bottom", transform: "rotateX(-90deg)" }}>
        {label && <span className={s.cubeLabel}>{label}</span>}
      </div>
      <div className={`${s.face} ${s.top}`} style={{ transform: `translateZ(${h})` }} />
    </div>
  );
}

/**
 * FX 04 — 3D page flythrough. The stack section starts as a flat page,
 * tilts back into a floor and the camera flies along it past each group,
 * with wireframe blocks standing either side. At the end the last panel
 * tilts back up to face you.
 */
export default function () {
  const ref = useRef<HTMLElement>(null);
  const runwayRef = useRef<HTMLDivElement>(null);
  const blockRefs = useRef<(HTMLDivElement | null)[]>([]);
  const fillRef = useRef<HTMLSpanElement>(null);
  const floorRef = useRef<HTMLDivElement>(null);
  const geometry = useRef({ pivot: 0, travel: 0, centers: [] as number[], vh: 1 });
  const still = useStill();

  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });

  const apply = (p: number) => {
    const runway = runwayRef.current;
    if (!runway) return;
    const g = geometry.current;

    const tilt = 64 * ease(clamp(p / 0.14)) * (1 - ease(clamp((p - 0.86) / 0.12)));
    const travel = ease(clamp((p - 0.05) / 0.85)) * g.travel;
    runway.style.transform = `rotateX(${tilt.toFixed(3)}deg) translate3d(0, ${travel.toFixed(1)}px, 0)`;

    const floor = floorRef.current;
    if (floor) {
      floor.style.transform = `rotateX(${tilt.toFixed(3)}deg)`;
      floor.style.backgroundPositionY = `${travel.toFixed(1)}px`;
      floor.style.opacity = clamp(tilt / 40).toFixed(3);
    }

    // Blocks that have flown past the reading line fade out before they
    // reach the camera. On the way in the fade eases in with the tilt; on
    // the way out passed blocks stay gone, so none peek in below the end.
    const lean = p < 0.5 ? clamp(tilt / 24) : 1;
    blockRefs.current.forEach((block, i) => {
      if (!block) return;
      const passed = travel - (g.pivot - g.centers[i]);
      const gone = clamp((passed - g.vh * 0.12) / (g.vh * 0.3));
      const fade = 1 - gone * lean;
      block.style.opacity = fade.toFixed(3);
      block.style.visibility = fade <= 0.001 ? "hidden" : "visible";
    });

    if (fillRef.current) fillRef.current.style.transform = `scaleX(${clamp(p).toFixed(4)})`;
  };

  const measure = () => {
    const runway = runwayRef.current;
    if (!runway) return;
    const centers = blockRefs.current.map((b) => (b ? b.offsetTop + b.offsetHeight / 2 : 0));
    const pivot = centers[0];
    const end = centers[centers.length - 1];
    geometry.current = { pivot, travel: pivot - end, centers, vh: window.innerHeight };
    runway.style.top = `calc(50% - ${pivot}px)`;
    runway.style.transformOrigin = `50% ${pivot}px`;
  };

  useLayoutEffect(() => {
    if (still) {
      if (runwayRef.current) runwayRef.current.style.top = "";
      return;
    }
    measure();
    apply(scrollYProgress.get());
    const observer = new ResizeObserver(() => {
      measure();
      apply(scrollYProgress.get());
    });
    if (runwayRef.current) observer.observe(runwayRef.current);
    return () => observer.disconnect();
    // measure/apply only touch refs.
  }, [still, scrollYProgress]);

  useMotionValueEvent(scrollYProgress, "change", (p) => {
    if (!still) apply(p);
  });

  // Fonts change block heights once they load.
  useEffect(() => {
    if (still) return;
    document.fonts.ready.then(() => {
      measure();
      apply(scrollYProgress.get());
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [still]);

  let cube = 0;

  return (
    <section
      ref={ref}
      id="fx-flythrough"
      data-fx="flythrough"
      aria-labelledby="stack-title"
      className={`${s.section} ${still ? s.still : ""}`}
    >
      <div className={s.sticky}>
        <div ref={floorRef} aria-hidden className={s.floor} />
        <div ref={runwayRef} className={s.runway}>

          {/* DOM order is reading order; column-reverse stacks it bottom-up. */}
          <div ref={(el) => { blockRefs.current[0] = el; }} className={`${s.block} ${s.header}`}>
            <SectionMarker num="01.1" label="STACK" />
            <h2 id="stack-title" className="mt-[1.75rem] display-2 text-ink">
              What I build with
            </h2>
            <p className="mt-[1.5rem] max-w-[30rem] body-lg text-ink-muted">
              Four groups of tools, from the languages I write every day to the
              things I&rsquo;m learning now.
            </p>
            {!still && (
              <p className="mt-[2.5rem] flex items-center gap-[0.75rem] label-sm text-ink-faint">
                <span className="h-[0.375rem] w-[0.375rem] rounded-full bg-accent" />
                Keep scrolling to fly through it
              </p>
            )}
          </div>

          {skills.map((group, i) => (
            <div
              key={group.category}
              ref={(el) => { blockRefs.current[i + 1] = el; }}
              className={s.block}
            >
              <div className={s.panel}>
                <Brackets size={10} inset={8} />
                <div className="flex items-start justify-between gap-[1.5rem]">
                  <div>
                    <p className="label-sm text-ink-faint">GROUP {pad(i + 1)} / {pad(skills.length)}</p>
                    <h3 className="mt-[1rem] display-3 text-ink">{group.category}</h3>
                  </div>
                  <span className={s.index}>{pad(i + 1)}</span>
                </div>
                <ul className={s.items}>
                  {group.items.map((item) => (
                    <li key={item} className={s.item}>
                      {item}
                    </li>
                  ))}
                </ul>
              </div>

              <Cube
                height={HEIGHTS[cube++ % HEIGHTS.length]}
                label={group.items[0]}
                style={{ left: `calc(-${CUBE}rem - 9%)`, top: "18%" }}
              />
              <Cube
                height={HEIGHTS[cube++ % HEIGHTS.length]}
                label={group.items[1]}
                style={{ left: "calc(100% + 9%)", top: "34%" }}
              />
            </div>
          ))}

          <div ref={(el) => { blockRefs.current[skills.length + 1] = el; }} className={`${s.block} ${s.end}`}>
            <p className="label-sm text-ink-faint">END OF STACK</p>
            <p className="mt-[1rem] display-3 text-ink">Next, what I&rsquo;ve built with it.</p>
          </div>
        </div>

        <div aria-hidden className={s.readout}>
          <span className="label-sm text-ink-faint">ALT</span>
          <span className={s.track}>
            <span ref={fillRef} className={s.fill} />
          </span>
          <span className="label-sm text-ink-faint">STACK</span>
        </div>
      </div>
    </section>
  );
}
