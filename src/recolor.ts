import type { GameTextures } from './textures';

/**
 * Push the sign atlas to the Cyberpunk Edgerunners palette without redrawing it:
 * reds become hot pink, ambers become orange, cyan stays cyan and whites stay
 * white. Runs once on the two atlas canvases right after they are painted.
 */
export function recolorSigns(tex: GameTextures): void {
  for (const atlas of [tex.signsV, tex.signsH]) {
    const img = atlas.texture.image as HTMLCanvasElement | undefined;
    if (!img || typeof img.getContext !== 'function') continue;
    const g = img.getContext('2d');
    if (!g) continue;
    const w = img.width, h = img.height;
    const data = g.getImageData(0, 0, w, h);
    const d = data.data;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i]! / 255;
      const gr = d[i + 1]! / 255;
      const b = d[i + 2]! / 255;
      const rg = Math.max(0, r - gr);
      if (rg < 0.02) continue;
      const ng = Math.min(1, gr * (1 - 0.25 * rg));
      const nb = Math.min(1, b + 0.62 * rg * (1 - b) + 0.1 * rg);
      d[i + 1] = Math.round(ng * 255);
      d[i + 2] = Math.round(nb * 255);
    }
    g.putImageData(data, 0, 0);
    atlas.texture.needsUpdate = true;
  }
}
