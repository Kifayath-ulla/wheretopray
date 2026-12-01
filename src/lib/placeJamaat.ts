import { fmtClock, slotsFor } from "./jamaatPick";
import type { Place } from "./types";

/** Display approved schedules verbatim when they contain more than one session.
 * The nearby-jamaat picker still ranks only individually parseable clock times. */
export function placeJamaatRows(place: Place, friday: boolean) {
  const rows = slotsFor(place, friday).map(({ key, label, mins }) => ({ key, label, time: fmtClock(mins) }));
  const fridaySchedule = place.jumuah_time?.trim() || place.iqama_times?.jumuah?.trim();
  if (friday && fridaySchedule && !rows.some(({ key }) => key === "jumuah")) {
    rows.unshift({ key: "jumuah", label: "Jumu'ah", time: fridaySchedule });
  }
  return rows;
}
