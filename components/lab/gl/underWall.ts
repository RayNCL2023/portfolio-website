import { captures, drawCover, fontFamily, loadImage } from "../assets";

/**
 * The image under the hero's paper: a dark, slightly rotated wall of
 * every project capture, captioned like contact-sheet frames. Built once
 * per size on a 2D canvas and uploaded as a texture.
 */
export default async function buildUnderWall(width: number, height: number, accent: string) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const images = await Promise.all(captures.map((c) => loadImage(c.src).catch(() => null)));
  const mono = fontFamily("--font-plex-mono", "ui-monospace, monospace");

  ctx.fillStyle = "#0b0b0b";
  ctx.fillRect(0, 0, width, height);

  // Same 22px dot rhythm as the paper side's dot matrix, inverted.
  const unit = Math.max(1, width / 1440);
  ctx.fillStyle = "rgba(247, 246, 243, 0.07)";
  for (let y = 11 * unit; y < height; y += 22 * unit) {
    for (let x = 11 * unit; x < width; x += 22 * unit) {
      ctx.fillRect(x, y, 1.2 * unit, 1.2 * unit);
    }
  }

  const tileW = Math.max(width * 0.24, 220 * unit);
  const tileH = tileW * 0.625;
  const gap = tileW * 0.09;
  const rowH = tileH + gap * 1.6;

  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.rotate((-7 * Math.PI) / 180);
  ctx.font = `500 ${Math.round(10.5 * unit)}px ${mono}`;
  ctx.textBaseline = "top";

  let n = 0;
  const rows = Math.ceil(height / rowH) + 2;
  const cols = Math.ceil(width / (tileW + gap)) + 3;
  for (let r = -rows; r <= rows; r++) {
    const offset = (r % 2) * (tileW + gap) * 0.5;
    for (let c = -cols; c <= cols; c++) {
      const index = Math.abs((r * 7 + c * 3 + 50) % captures.length);
      const capture = captures[index];
      const img = images[index];
      const x = c * (tileW + gap) + offset - tileW / 2;
      const y = r * rowH - tileH / 2;
      n++;

      if (img) {
        ctx.save();
        ctx.filter = "grayscale(1) brightness(0.62) contrast(1.08)";
        drawCover(ctx, img, x, y, tileW, tileH);
        ctx.restore();

        // Every seventh frame is duotoned in the accent, a quiet rhythm
        // that ties the dark side back to the paper side.
        if (n % 7 === 3) {
          ctx.save();
          ctx.globalCompositeOperation = "multiply";
          ctx.fillStyle = accent;
          ctx.globalAlpha = 0.85;
          ctx.fillRect(x, y, tileW, tileH);
          ctx.restore();
        }
      }

      ctx.strokeStyle = "rgba(247, 246, 243, 0.16)";
      ctx.lineWidth = unit;
      ctx.strokeRect(x + 0.5, y + 0.5, tileW - 1, tileH - 1);

      ctx.fillStyle = "rgba(247, 246, 243, 0.42)";
      const label = `${capture.project.title.split(":")[0].toUpperCase()}`;
      const frame = `${String(capture.frame + 1).padStart(2, "0")}/${String(capture.frameCount).padStart(2, "0")}`;
      ctx.fillText(label, x, y + tileH + 9 * unit);
      ctx.fillText(frame, x + tileW - ctx.measureText(frame).width, y + tileH + 9 * unit);
    }
  }
  ctx.restore();

  // Soft vignette so the frame edges never compete with the type.
  const vignette = ctx.createRadialGradient(width * 0.5, height * 0.5, height * 0.2, width * 0.5, height * 0.5, Math.max(width, height) * 0.75);
  vignette.addColorStop(0, "rgba(11, 11, 11, 0)");
  vignette.addColorStop(1, "rgba(11, 11, 11, 0.75)");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);

  return canvas;
}
