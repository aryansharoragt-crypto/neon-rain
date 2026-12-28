/**
 * City road network and the Neon Expressway. One source of truth for the road
 * shader, buildings, traffic lanes, gates and collisions.
 *
 * Coordinates: x runs east, z runs south (the car starts facing -Z).
 * Left-hand traffic, like Tokyo: southbound lanes sit at x < 0 on the avenue.
 */

export type RoadKind = 'main' | 'ring' | 'cross' | 'alley' | 'hw';

export const KIND_CODE: Record<RoadKind, number> = { main: 0, cross: 1, ring: 2, alley: 3, hw: 4 };
export const SIDEWALK: Record<RoadKind, number> = { main: 5.5, ring: 8, cross: 4, alley: 2.5, hw: 5.5 };
export const TRAFFIC_SPEED: Record<RoadKind, number> = { main: 14, ring: 18.5, cross: 11, alley: 7.5, hw: 24 };
