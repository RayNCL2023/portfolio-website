"use client";

import { useEffect, type RefObject } from "react";

export type Stage = {
  /** Called with false when the section leaves the viewport or the tab hides. */
  setActive(active: boolean): void;
  dispose(): void;
};

/**
 * Creates a WebGL stage the first time its section nears the viewport,
 * runs it only while visible, and tears it down on unmount. Every
 * effect on the lab page goes through this, so at most two or three
 * render loops are ever running at once.
 */
export default function useStage(
  ref: RefObject<HTMLElement | null>,
  create: (host: HTMLElement) => Promise<Stage | null>,
  { rootMargin = "30% 0px", enabled = true }: { rootMargin?: string; enabled?: boolean } = {}
) {
  useEffect(() => {
    const host = ref.current;
    if (!host || !enabled) return;

    let stage: Stage | null = null;
    let disposed = false;
    let visible = false;
    let creating = false;

    const sync = () => stage?.setActive(visible && !document.hidden);

    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        if (visible && !stage && !creating) {
          creating = true;
          create(host)
            .then((created) => {
              if (disposed) {
                created?.dispose();
                return;
              }
              stage = created;
              sync();
            })
            .catch((error) => console.warn("[lab] effect failed to start", error));
        }
        sync();
      },
      { rootMargin }
    );
    observer.observe(host);
    document.addEventListener("visibilitychange", sync);

    return () => {
      disposed = true;
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
      stage?.dispose();
      stage = null;
    };
    // The factory is stable per component; re-creating on every render
    // would rebuild the GL context.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref, enabled, rootMargin]);
}

/** requestAnimationFrame loop that can be paused, with a clamped delta. */
export class Loop {
  private raf = 0;
  private last = 0;
  private running = false;

  constructor(private readonly tick: (dt: number, time: number) => void) {}

  start() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const frame = (now: number) => {
      if (!this.running) return;
      const dt = Math.min((now - this.last) / 1000, 1 / 20);
      this.last = now;
      this.tick(dt, now / 1000);
      this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  set(active: boolean) {
    if (active) this.start();
    else this.stop();
  }
}
