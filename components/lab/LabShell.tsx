"use client";

import { useEffect } from "react";
import Lenis from "lenis";
import "lenis/dist/lenis.css";
import { scroll } from "./scroll";
import useStill from "./useStill";

/**
 * Smooth scrolling for the lab page only. Several effects (genie cards,
 * the tunnel, the flythrough) read scroll velocity, and Lenis gives a
 * velocity that eases instead of jumping between wheel notches.
 * Reduced motion keeps native scrolling and reports zero velocity.
 */
export default function ({ children }: { children: React.ReactNode }) {
  const reduce = useStill();

  useEffect(() => {
    if (reduce) {
      const onScroll = () => {
        scroll.y = window.scrollY;
        scroll.velocity = 0;
      };
      onScroll();
      window.addEventListener("scroll", onScroll, { passive: true });
      return () => window.removeEventListener("scroll", onScroll);
    }

    // The global stylesheet asks for CSS smooth scrolling, which fights
    // Lenis. Lenis's own stylesheet overrides it while this is mounted.
    const lenis = new Lenis({
      autoRaf: true,
      lerp: 0.09,
      anchors: { offset: -72 },
    });
    lenis.on("scroll", (l: Lenis) => {
      scroll.y = l.scroll;
      scroll.velocity = l.velocity;
    });

    return () => {
      lenis.destroy();
      scroll.velocity = 0;
    };
  }, [reduce]);

  return <>{children}</>;
}
