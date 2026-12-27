import type * as THREE from 'three';
import { createPolice, type PoliceSystem } from './police';
import type { GameTextures } from './textures';

/**
 * Chase units use the sedan shape from traffic.ts. That body is taller than the
 * old box and has two material groups, so lift the light bar and siren glow to
 * the new roof and hand the body both materials. Markings are unchanged.
 */
export function createNeonPolice(scene: THREE.Scene, tex: GameTextures): PoliceSystem {
  const sys = createPolice(scene, tex);
  for (const c of sys.cops) {
    const k = c.group.children;
    const body = k[0] as THREE.Mesh;
    const m = body.material as THREE.Material;
    body.material = [m, m];
    for (let i = 1; i < 7 && i < k.length; i++) {
      const o = k[i]!;
      if (i <= 2) o.position.y = 1.5; // red and blue roof bars
      else if (i === 3) o.position.set(0, 0.7, -2.26); // front bar
      else if (i === 4) o.position.set(0, 0.78, 2.26); // rear bar
      else o.position.y = 1.72; // siren glow sprites
    }
  }
  return sys;
}
