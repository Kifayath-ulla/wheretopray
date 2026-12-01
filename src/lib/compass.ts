type OrientationReading = { alpha?: number | null; absolute?: boolean; webkitCompassHeading?: number; webkitCompassAccuracy?: number };

/** Ignore relative gyroscope angles and invalid/un-calibrated compass samples. */
export function compassHeading(event: OrientationReading, absoluteEvent: boolean, screenAngle = 0): number | null {
  let heading: number;
  if (typeof event.webkitCompassHeading === "number") {
    if (event.webkitCompassAccuracy != null && (!Number.isFinite(event.webkitCompassAccuracy) || event.webkitCompassAccuracy < 0)) return null;
    heading = event.webkitCompassHeading;
  } else if ((absoluteEvent || event.absolute) && typeof event.alpha === "number") {
    heading = 360 - event.alpha;
  } else return null;
  if (!Number.isFinite(heading) || !Number.isFinite(screenAngle)) return null;
  return ((heading + screenAngle) % 360 + 360) % 360;
}
