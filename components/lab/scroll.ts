// Shared scroll readout for the lab page. Lenis writes it on every
// scroll tick; effects read it inside their own animation loops, so
// nothing re-renders React just because the page moved.
export const scroll = {
  y: 0,
  // Pixels per frame, signed: positive while scrolling down.
  velocity: 0,
};

// Fired on window when the physics toy in Contact switches the accent,
// so WebGL effects can recolour without reading CSS every frame.
export const ACCENT_EVENT = "lab:accent";

export function readAccent(): string {
  if (typeof window === "undefined") return "#ff3b30";
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue("--accent")
    .trim();
  return value || "#ff3b30";
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean;
  const n = parseInt(full, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
