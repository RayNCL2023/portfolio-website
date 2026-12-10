import { projects, type Project } from "@/data/site.config";

export type Capture = {
  src: string;
  project: Project;
  projectIndex: number;
  frame: number;
  frameCount: number;
};

/** Every screenshot on the site, in project order. */
export const captures: Capture[] = projects.flatMap((project, projectIndex) =>
  (project.media?.frames ?? []).map((src, frame, all) => ({
    src,
    project,
    projectIndex,
    frame,
    frameCount: all.length,
  }))
);

/** Anchor id of a project card on the lab page. */
export const projectAnchor = (i: number) => `project-${String(i + 1).padStart(2, "0")}`;

const imageCache = new Map<string, Promise<HTMLImageElement>>();

export function loadImage(src: string): Promise<HTMLImageElement> {
  const cached = imageCache.get(src);
  if (cached) return cached;

  const promise = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load ${src}`));
    img.src = src;
  });
  imageCache.set(src, promise);
  return promise;
}

/** Resolves the generated next/font family behind one of the font variables. */
export function fontFamily(variable: string, fallback: string): string {
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(variable)
    .trim();
  return value ? `${value}, ${fallback}` : fallback;
}

export function cssVar(name: string, fallback: string): string {
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  return value || fallback;
}

/** Draws an image into a box the way `object-fit: cover` would. */
export function drawCover(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource & { width: number; height: number },
  x: number,
  y: number,
  w: number,
  h: number
) {
  const scale = Math.max(w / img.width, h / img.height);
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(img, (img.width - sw) / 2, 0, sw, sh, x, y, w, h);
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const words = text.split(" ");
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * A stand-in "screen" for projects without screenshots: ink panel, dot
 * matrix, the title set in the display face. Used where a texture is
 * required and an empty slot would read as broken.
 */
export function titleCard(project: Project, index: number, width = 1120, height = 700) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const display = fontFamily("--font-switzer", "system-ui, sans-serif");
  const mono = fontFamily("--font-plex-mono", "ui-monospace, monospace");
  const s = width / 1120;

  ctx.fillStyle = "#0e0e0e";
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = "rgba(247, 246, 243, 0.09)";
  for (let y = 22 * s; y < height; y += 22 * s) {
    for (let x = 22 * s; x < width; x += 22 * s) {
      ctx.beginPath();
      ctx.arc(x, y, 1.3 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const pad = 72 * s;
  ctx.fillStyle = "rgba(247, 246, 243, 0.55)";
  ctx.font = `500 ${20 * s}px ${mono}`;
  ctx.letterSpacing = `${3 * s}px`;
  ctx.fillText(`PRJ ${String(index + 1).padStart(2, "0")}`, pad, pad + 14 * s);
  ctx.fillText(project.status.toUpperCase(), width - pad - ctx.measureText(project.status.toUpperCase()).width, pad + 14 * s);

  ctx.letterSpacing = `${-3 * s}px`;
  ctx.fillStyle = "#f7f6f3";
  ctx.font = `800 ${92 * s}px ${display}`;
  const lines = wrapLines(ctx, project.title, width - pad * 2);
  const lineHeight = 88 * s;
  lines.forEach((line, i) => {
    ctx.fillText(line, pad, height - pad - (lines.length - 1 - i) * lineHeight - 40 * s);
  });

  ctx.letterSpacing = `${3 * s}px`;
  ctx.font = `500 ${18 * s}px ${mono}`;
  ctx.fillStyle = "rgba(247, 246, 243, 0.45)";
  ctx.fillText(project.tags.join("   ").toUpperCase(), pad, height - pad + 6 * s);

  return canvas;
}

/**
 * A 4×4 atlas of project screens for the tunnel: up to four frames per
 * project, a typeset card for projects without media, repeated to fill.
 */
export async function screenAtlas(tileW = 512, tileH = 320) {
  const sources: (HTMLImageElement | HTMLCanvasElement)[] = [];
  await Promise.all(
    projects.map(async (project, i) => {
      const frames = project.media?.frames ?? [];
      if (!frames.length) {
        sources[i * 4] = titleCard(project, i, tileW * 2, tileH * 2);
        return;
      }
      const picks = frames.length <= 4 ? frames : [0, 1, 2, 3].map((k) => frames[Math.floor((k * frames.length) / 4)]);
      const images = await Promise.all(picks.map((src) => loadImage(src)));
      images.forEach((img, k) => {
        sources[i * 4 + k] = img;
      });
    })
  );
  const list = sources.filter(Boolean);

  const canvas = document.createElement("canvas");
  canvas.width = tileW * 4;
  canvas.height = tileH * 4;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  for (let t = 0; t < 16; t++) {
    const source = list[t % list.length];
    drawCover(ctx, source, (t % 4) * tileW, Math.floor(t / 4) * tileH, tileW, tileH);
  }
  return canvas;
}
