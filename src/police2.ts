import type * as THREE from 'three';
import { createPolice, type PoliceSystem } from './police';
import type { GameTextures } from './textures';

/**
 * Chase units now use the dedicated patrol sedan built in police.ts
 * (dark two-tone body, livery, push bar, roof light bar and road glow).
 */
export function createNeonPolice(scene: THREE.Scene, tex: GameTextures): PoliceSystem {
  return createPolice(scene, tex);
}
