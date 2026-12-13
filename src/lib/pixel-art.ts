// Pixel pictures for the articles (public/data/articles/<slug>.json → "image"): a grid of characters, one per
// pixel, each mapped to a colour by the palette. Drawn as an SVG of merged horizontal runs, so a 128×72 picture
// is a few hundred rectangles, crisp at any size. scripts/prerender.mjs draws the same SVG for the static pages.
export interface PixelImage { palette: Record<string, string>; rows: string[]; alt?: { fr: string; en: string } }

const escAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const HEX = /^#[0-9a-fA-F]{3,8}$/;

/** The picture as an SVG string; `label` becomes its accessible name. Unknown characters are left empty. */
export function pixelArtSvg(img: PixelImage, label = "", cls = "px-art"): string {
  const h = img.rows.length;
  const w = Math.max(0, ...img.rows.map((r) => r.length));
  const byColour = new Map<string, string[]>();
  img.rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const ch = row[x];
      let end = x + 1;
      while (end < row.length && row[end] === ch) end++;
      const colour = img.palette[ch];
      if (colour && HEX.test(colour)) {
        const list = byColour.get(colour) ?? [];
        list.push(`M${x} ${y}h${end - x}v1h-${end - x}z`);
        byColour.set(colour, list);
      }
      x = end;
    }
  });
  const paths = [...byColour].map(([c, d]) => `<path fill="${c}" d="${d.join("")}"/>`).join("");
  const a11y = label ? `role="img" aria-label="${escAttr(label)}"` : `aria-hidden="true"`;
  return `<svg class="${cls}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid meet" shape-rendering="crispEdges" ${a11y}>${paths}</svg>`;
}
