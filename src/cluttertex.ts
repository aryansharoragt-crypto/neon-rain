// Canvas textures for the clutter layer: graffiti / poster / broken-glass atlas
// and a soft splat blob for puddles and oil stains.
import * as THREE from 'three';

export function makeDecalAtlas(): THREE.CanvasTexture {
  const cols = 4, rows = 3;
  const cw = 256;
  const c = document.createElement('canvas');
  c.width = cols * cw;
  c.height = rows * cw;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, c.width, c.height);
  const tags: [string, string, string][] = [
    ['NEON', '#ff2d9a', '#19e3ff'],
    ['RUST', '#19e3ff', '#ff8a1f'],
    ['NO FUTURE', '#ff8a1f', '#ff2d9a'],
    ['GHOST', '#e9f2ff', '#ff2d6b'],
  ];
  // Cells 0-3: spray tags.
  tags.forEach(([text, col, accent], i) => {
    const ox = (i % cols) * cw;
    const oy = Math.floor(i / cols) * cw;
    g.save();
    g.translate(ox + cw / 2, oy + cw / 2);
    g.rotate(-0.12 + (i % 2) * 0.16);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `${text.length > 6 ? 44 : 74}px Impact, "Arial Narrow", sans-serif`;
    g.lineJoin = 'round';
    g.lineWidth = 10;
    g.strokeStyle = 'rgba(0,0,0,0.85)';
    g.strokeText(text, 0, 0);
    g.lineWidth = 4;
    g.strokeStyle = accent;
    g.strokeText(text, 0, 0);
    g.fillStyle = col;
    g.fillText(text, 0, 0);
    // Drips and underline swipe.
    g.fillStyle = col;
    for (let k = 0; k < 7; k++) {
      const dx = -90 + k * 30 + ((i * 13 + k * 7) % 11);
      g.fillRect(dx, 26 + (k % 3) * 6, 4, 14 + ((i + k) % 5) * 7);
    }
    g.beginPath();
    g.moveTo(-104, 46);
    g.quadraticCurveTo(0, 66, 108, 38);
    g.lineWidth = 6;
    g.strokeStyle = accent;
    g.stroke();
    g.restore();
  });
  // Cells 4-7: taped posters.
  const posters: [string, string, string, string][] = [
    ['MISSING', 'ANDROID 7', '#ffd23a', '#20140a'],
    ['NEON RAIN', 'LIVE 24H', '#ff2d9a', '#fff0fa'],
    ['NO VACANCY', 'SECTOR 9', '#19e3ff', '#04121a'],
    ['CHEAP CHROME', 'CASH ONLY', '#f4f1e6', '#b0121a'],
  ];
  posters.forEach(([a, b, bg, fg], i) => {
    const ox = (4 + (i % cols)) % cols * cw;
    const oy = Math.floor((4 + i) / cols) * cw;
    g.fillStyle = bg;
    g.fillRect(ox + 22, oy + 14, cw - 44, cw - 28);
    // Creases and torn corner.
    g.fillStyle = 'rgba(0,0,0,0.16)';
    g.fillRect(ox + 22, oy + 120, cw - 44, 3);
    g.fillStyle = 'rgba(0,0,0,0.3)';
    g.beginPath();
    g.moveTo(ox + cw - 22, oy + cw - 14);
    g.lineTo(ox + cw - 62, oy + cw - 14);
    g.lineTo(ox + cw - 22, oy + cw - 54);
    g.fill();
    g.fillStyle = fg;
    g.textAlign = 'center';
    g.font = '30px Impact, "Arial Narrow", sans-serif';
    g.fillText(a, ox + cw / 2, oy + 92);
    g.font = '24px Impact, "Arial Narrow", sans-serif';
    g.fillText(b, ox + cw / 2, oy + 142);
    g.fillRect(ox + 58, oy + 164, cw - 116, 6);
    g.fillStyle = 'rgba(40,40,40,0.55)';
    g.fillRect(ox + 14, oy + 18, 46, 15);
    g.fillRect(ox + cw - 60, oy + 18, 46, 15);
  });
  // Cells 8-9: shattered glass.
  for (let k = 0; k < 2; k++) {
    const ox = (8 + k) * cw;
    const oy = 2 * cw;
    g.save();
    g.translate(ox + cw / 2, oy + cw / 2);
    g.strokeStyle = 'rgba(220,235,255,0.85)';
    g.lineWidth = 2.5;
    const cx = k === 0 ? -12 : 14;
    const cy = 8;
    for (let i = 0; i < 13; i++) {
      const a = (i / 13) * 6.283 + k * 0.4;
      const r = 50 + ((i * 37) % 60);
      const mx = cx + Math.cos(a + 0.2) * r * 0.45;
      const my = cy + Math.sin(a + 0.2) * r * 0.45;
      g.beginPath();
      g.moveTo(cx, cy);
      g.lineTo(mx, my);
      g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      g.stroke();
    }
    for (let i = 0; i < 2; i++) {
      g.beginPath();
      g.arc(cx, cy, 34 + i * 34, 0.3 + k, 2.4 + k);
      g.stroke();
    }
    g.fillStyle = 'rgba(4,6,10,0.55)';
    g.beginPath();
    g.moveTo(cx - 26, cy - 18);
    g.lineTo(cx + 22, cy - 26);
    g.lineTo(cx + 34, cy + 14);
    g.lineTo(cx - 8, cy + 30);
    g.fill();
    g.restore();
  }
  // Cells 10-11: stencil stickers.
  for (let k = 0; k < 2; k++) {
    const ox = (10 + k) * cw;
    const oy = 2 * cw;
    g.fillStyle = k === 0 ? '#e8e4d2' : '#15161a';
    g.beginPath();
    g.arc(ox + cw / 2, oy + cw / 2, 78, 0, 6.283);
    g.fill();
    g.strokeStyle = k === 0 ? '#b0121a' : '#19e3ff';
    g.lineWidth = 10;
    g.beginPath();
    g.arc(ox + cw / 2, oy + cw / 2, 62, 0.4, 5.4);
    g.stroke();
    g.fillStyle = k === 0 ? '#b0121a' : '#19e3ff';
    g.font = '54px Impact, "Arial Narrow", sans-serif';
    g.textAlign = 'center';
    g.fillText(k === 0 ? '09' : 'X', ox + cw / 2, oy + cw / 2 + 20);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function makeSplatTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 128, 128);
  const blob = (x: number, y: number, r: number, a: number) => {
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, `rgba(255,255,255,${a})`);
    grd.addColorStop(0.6, `rgba(255,255,255,${a * 0.55})`);
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(x, y, r, 0, 6.283);
    g.fill();
  };
  blob(64, 64, 56, 0.95);
  blob(40, 52, 26, 0.6);
  blob(88, 72, 24, 0.6);
  blob(70, 34, 18, 0.5);
  blob(54, 92, 18, 0.5);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}
