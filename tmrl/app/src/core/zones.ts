import type { AthleteZones, Zone } from './types';

/**
 * Bands as a share of threshold speed (the pace you can hold for about an hour).
 * Z1 recovery, Z2 easy/aerobic, Z3 tempo, Z4 threshold, Z5 VO2max.
 */
const BANDS: Record<Zone, [number, number]> = {
  1: [0.65, 0.75],
  2: [0.75, 0.85],
  3: [0.85, 0.95],
  4: [0.95, 1.02],
  5: [1.02, 1.1],
};

/** Suggested zones from threshold pace (sec/km). The coach can change any of them. */
export function zonesFromThreshold(threshold: number): AthleteZones {
  const out = {} as AthleteZones;
  for (const z of [1, 2, 3, 4, 5] as Zone[]) {
    const [lo, hi] = BANDS[z];
    out[z] = { fast: Math.round(threshold / hi), slow: Math.round(threshold / lo) };
  }
  return out;
}

/** 5K race pace is about 4% faster than threshold pace. */
export function thresholdFrom5k(pace5k: number): number {
  return Math.round(pace5k * 1.04);
}
