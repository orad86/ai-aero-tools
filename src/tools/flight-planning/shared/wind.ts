// Wind triangle along a fixed track.

export interface WindComponents {
  /** Along-track component, knots; positive = headwind, negative = tailwind. */
  headwindKt: number;
  /** Cross-track component, knots; positive = from the right. */
  crosswindKt: number;
  /** Ground speed holding the track, knots; 0 when the wind stops all progress. */
  groundSpeedKt: number;
}

/**
 * Ground speed holding a track: GS = √(TAS² − XW²) − HW (E6B wind side; FAA-H-8083-25C ch. 16).
 * 0 when the crosswind is at least TAS (no heading holds the track) or GS would not be positive.
 */
export function windComponents(params: {
  tasKt: number;
  trackDeg: number;
  windDirectionDeg: number;
  windSpeedKt: number;
}): WindComponents {
  const angle = ((params.windDirectionDeg - params.trackDeg) * Math.PI) / 180;
  const headwindKt = params.windSpeedKt * Math.cos(angle);
  const crosswindKt = params.windSpeedKt * Math.sin(angle);
  if (Math.abs(crosswindKt) >= params.tasKt) return { headwindKt, crosswindKt, groundSpeedKt: 0 };
  const groundSpeedKt = Math.sqrt(params.tasKt ** 2 - crosswindKt ** 2) - headwindKt;
  return { headwindKt, crosswindKt, groundSpeedKt: Math.max(0, groundSpeedKt) };
}
