"use client";

import { useEffect, useRef, useState } from "react";
import { projects, type Project, type ProjectStatus } from "@/data/site.config";
import GridLines from "@/components/GridLines";
import Brackets from "@/components/Brackets";
import SectionMarker from "@/components/SectionMarker";
import Reveal from "@/components/Reveal";
import ProjectMedia from "@/components/ProjectMedia";
import useStage from "./useStage";
import useStill from "./useStill";
import { ACCENT_EVENT, readAccent, scroll } from "./scroll";
import { loadImage, projectAnchor, titleCard } from "./assets";
import type ProductFlip from "./gl/ProductFlip";
import s from "./ProjectsGenie.module.scss";

const statusLabel: Record<ProjectStatus, string> = {
  shipped: "shipped",
  building: "building",
  planned: "planned",
};

const pad = (n: number) => String(n).padStart(2, "0");

function CardLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="group/link relative label-sm text-ink-soft transition-colors duration-200 hover:text-ink"
    >
      {children}
      <span className="absolute -bottom-[0.375rem] left-0 h-px w-full origin-left scale-x-0 bg-accent transition-transform duration-300 ease-[var(--ease)] group-hover/link:scale-x-100" />
    </a>
  );
}

function CardBody({ project, index, total }: { project: Project; index: number; total: number }) {
  const live = project.status === "building";
  return (
    <div className={s.body}>
      <Brackets size={10} inset={8} />
      <ProjectMedia project={project} animate={false} className="mb-[2rem] lg:hidden" />

      <div className="flex items-center justify-between gap-[1rem]">
        <span className="label-sm text-ink-faint">
          PRJ {pad(index + 1)}/{pad(total)}
        </span>
        <span className="flex items-center gap-[0.5rem] label-sm text-ink-muted">
          <span
            className={`h-[0.375rem] w-[0.375rem] rounded-full ${
              live ? "bg-accent" : project.status === "shipped" ? "bg-ink" : "border border-ink-faint"
            }`}
            style={live ? { animation: "signal-pulse 2.4s var(--ease) infinite" } : undefined}
          />
          {statusLabel[project.status]}
        </span>
      </div>

      {project.awards && (
        <p className="mt-[2rem] flex flex-wrap items-center gap-x-[1rem] gap-y-[0.5rem] label-sm text-accent">
          {project.awards.map((award) => (
            <span key={award}>★ {award}</span>
          ))}
        </p>
      )}

      <h3 className={`${project.awards ? "mt-[0.75rem]" : "mt-[2rem]"} display-3 text-ink`}>{project.title}</h3>
      <p className="mt-[1rem] max-w-[28rem] body-base text-ink-muted">{project.description}</p>

      <div className="mt-[2rem] flex flex-wrap items-center justify-between gap-x-[1.5rem] gap-y-[1rem] border-t border-rule-soft pt-[1.5rem]">
        <div className="flex flex-wrap gap-x-[1.25rem] gap-y-[0.5rem]">
          {project.tags.map((tag) => (
            <span key={tag} className="label-sm text-ink-faint">
              {tag}
            </span>
          ))}
        </div>
        {project.github && <CardLink href={project.github}>Code ↗</CardLink>}
      </div>
    </div>
  );
}

/**
 * FX 05 — Genie scroll, and FX 06 — 3D product flip.
 *
 * Each card has a sliced twin. While the page moves, the twin's slices
 * pinch toward the leading edge in proportion to scroll speed, like the
 * macOS genie; a spring snaps them back with a little overshoot when you
 * stop. Meanwhile the rail's device turns to whichever card is centred.
 */
export default function () {
  const still = useStill();
  const [active, setActive] = useState(0);
  const total = projects.length;
  const cardRefs = useRef<(HTMLElement | null)[]>([]);
  const stripRefs = useRef<(HTMLDivElement | null)[][]>([]);
  const flipHolderRef = useRef<HTMLDivElement>(null);
  const flipCanvasRef = useRef<HTMLCanvasElement>(null);
  const flipRef = useRef<ProductFlip | null>(null);
  const [strips, setStrips] = useState(20);

  useEffect(() => {
    setStrips(window.matchMedia("(max-width: 767px)").matches ? 12 : 20);
  }, []);

  // ── Genie warp + scroll-derived project index ──────────────
  useEffect(() => {
    const cards = cardRefs.current;
    const visible = new Set<number>();
    const heights = cards.map((c) => c?.offsetHeight ?? 0);

    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        const i = Number((e.target as HTMLElement).dataset.index);
        if (e.isIntersecting) visible.add(i);
        else visible.delete(i);
      });
    });
    const ro = new ResizeObserver(() => {
      cards.forEach((c, i) => {
        heights[i] = c?.offsetHeight ?? 0;
      });
    });
    cards.forEach((c) => {
      if (!c) return;
      io.observe(c);
      ro.observe(c);
    });

    let amp = 0;
    let ampVel = 0;
    let dir = 1;
    let warping = false;
    let shownIndex = 0;
    let raf = 0;
    let last = performance.now();

    const warp = (card: number) => {
      const list = stripRefs.current[card];
      const h = heights[card];
      if (!list || !h) return;
      const n = strips;
      const lead = (y: number) => (dir > 0 ? 1 - y : y);
      const disp = (y: number) => -dir * amp * 0.32 * h * Math.pow(lead(y), 2);
      for (let i = 0; i < n; i++) {
        const el = list[i];
        if (!el) continue;
        const y0 = i / n;
        const y1 = (i + 1) / n;
        const top = y0 * h + disp(y0);
        const bottom = y1 * h + disp(y1);
        const sy = (bottom - top) / (h / n);
        const sx = 1 - amp * Math.pow(lead((y0 + y1) / 2), 1.8);
        el.style.transform = `translate3d(0, ${(top - y0 * h).toFixed(2)}px, 0) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
      }
    };

    const tick = (now: number) => {
      const dt = Math.min((now - last) / 1000, 1 / 30);
      last = now;

      // Spring toward a speed-proportional pinch; under-damped so the
      // release overshoots slightly — the "snap back".
      const v = scroll.velocity;
      if (Math.abs(v) > 0.4) dir = Math.sign(v);
      const target = still ? 0 : Math.min(0.32, Math.abs(v) * 0.014);
      const acc = 180 * (target - amp) - 14 * ampVel;
      ampVel += acc * dt;
      amp += ampVel * dt;

      const on = Math.abs(amp) > 0.003 || Math.abs(ampVel) > 0.03;
      if (on !== warping) {
        warping = on;
        cards.forEach((c) => c?.setAttribute("data-warp", on ? "on" : "off"));
      }
      if (on) visible.forEach(warp);

      // Fractional index: where the viewport's centre falls between
      // neighbouring cards' centres.
      const mid = window.innerHeight / 2;
      const centers = cards.map((c) => {
        if (!c) return 0;
        const r = c.getBoundingClientRect();
        return r.top + r.height / 2;
      });
      let f = 0;
      if (mid >= centers[centers.length - 1]) f = centers.length - 1;
      else if (mid > centers[0]) {
        for (let i = 0; i < centers.length - 1; i++) {
          if (mid >= centers[i] && mid < centers[i + 1]) {
            f = i + (mid - centers[i]) / (centers[i + 1] - centers[i]);
            break;
          }
        }
      }
      flipRef.current?.setIndex(f);
      const index = Math.round(f);
      if (index !== shownIndex) {
        shownIndex = index;
        setActive(index);
      }

      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
    };
  }, [still, strips]);

  // ── The rail's 3D device (desktop only) ─────────────────────
  useStage(
    flipHolderRef,
    async (holder) => {
      const canvas = flipCanvasRef.current;
      if (!canvas || !window.matchMedia("(min-width: 1024px)").matches) return null;

      await document.fonts.ready;
      const [{ default: Flip }, items] = await Promise.all([
        import("./gl/ProductFlip"),
        Promise.all(
          projects.map(async (project, i) => ({
            frames: project.media
              ? await Promise.all(project.media.frames.map((src) => loadImage(src)))
              : [titleCard(project, i)],
            interval: project.media?.interval ?? 1000,
            live: project.status === "building",
          }))
        ),
      ]);

      const flip = new Flip(canvas, items, readAccent());
      flipRef.current = flip;

      const onMove = (e: PointerEvent) => {
        const r = holder.getBoundingClientRect();
        const x = ((e.clientX - r.left) / r.width) * 2 - 1;
        const y = ((e.clientY - r.top) / r.height) * 2 - 1;
        flip.setPointer(Math.max(-1.5, Math.min(1.5, x)), Math.max(-1.5, Math.min(1.5, y)));
      };
      window.addEventListener("pointermove", onMove, { passive: true });
      const ro = new ResizeObserver(() => flip.resize());
      ro.observe(holder);
      const onAccent = () => flip.setAccent(readAccent());
      window.addEventListener(ACCENT_EVENT, onAccent);

      return {
        setActive: (on) => flip.setActive(on),
        dispose: () => {
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener(ACCENT_EVENT, onAccent);
          ro.disconnect();
          flipRef.current = null;
          flip.dispose();
        },
      };
    },
    { enabled: !still, rootMargin: "10% 0px" }
  );

  const current = projects[active] ?? projects[0];

  return (
    <section
      id="projects"
      data-fx="genie flip"
      className="relative border-t border-rule py-[var(--section-y)]"
    >
      <GridLines />

      <div className="shell relative grid grid-cols-1 gap-x-[4rem] gap-y-[3.5rem] lg:grid-cols-[minmax(0,0.42fr)_minmax(0,0.58fr)]">
        <div className="lg:sticky lg:top-[7rem] lg:self-start">
          <Reveal>
            <SectionMarker num="02" label="PROJECTS" />
            <h2 className="mt-[1.75rem] display-2 text-ink">Things I&rsquo;ve built</h2>
          </Reveal>

          <div ref={flipHolderRef} className={`${s.flip} hidden lg:block`}>
            {!still && (
              <canvas
                ref={flipCanvasRef}
                role="img"
                aria-label={`${current.title}, shown on a turning device`}
                className={s.flipCanvas}
              />
            )}
          </div>

          <Reveal delay={120}>
            <div className="mt-[1.5rem] flex items-end justify-between gap-[1.5rem] border-t border-rule pt-[1.5rem]">
              <div>
                <p className="label-sm text-ink-faint">INDEX</p>
                <p className="mt-[1rem] flex items-baseline gap-[0.5rem]">
                  <span
                    key={active}
                    className="metric text-[3.75rem] leading-none text-accent"
                    style={{ animation: "pop-in 400ms var(--ease) both" }}
                  >
                    {pad(active + 1)}
                  </span>
                  <span className="metric text-[1.25rem] leading-none text-ink-faint">
                    / {pad(total)}
                  </span>
                </p>
              </div>
              <div className="text-right">
                <p className="label-sm text-ink-faint">{statusLabel[current.status].toUpperCase()}</p>
                {!still && (
                  <p className="mt-[0.75rem] label-sm text-ink-faint">Scroll fast, then stop</p>
                )}
              </div>
            </div>
          </Reveal>
        </div>

        <div className="flex flex-col gap-[1.5rem]">
          {projects.map((project, i) => (
            <article
              key={project.title}
              id={projectAnchor(i)}
              ref={(el) => {
                cardRefs.current[i] = el;
              }}
              data-index={i}
              data-warp="off"
              className={`${s.card} ${active === i ? s.active : ""}`}
            >
              <div className={s.real}>
                <CardBody project={project} index={i} total={total} />
              </div>

              {/* The sliced twin. Inert and hidden from assistive tech: it is
                  a picture of the card, not a second copy of its content. */}
              <div aria-hidden inert className={s.strips}>
                {Array.from({ length: strips }, (_, k) => (
                  <div
                    key={k}
                    ref={(el) => {
                      (stripRefs.current[i] ??= [])[k] = el;
                    }}
                    className={s.strip}
                    style={{ top: `${(k * 100) / strips}%`, height: `calc(${100 / strips}% + 1px)` }}
                  >
                    <div
                      className={s.stripInner}
                      // Strips overlap by 1px to hide seams; subtract it back
                      // out so every slice shows exactly its band of the card.
                      style={{ top: `calc(${-k} * (100% - 1px))`, height: `calc(${strips} * (100% - 1px))` }}
                    >
                      <CardBody project={project} index={i} total={total} />
                    </div>
                  </div>
                ))}
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
