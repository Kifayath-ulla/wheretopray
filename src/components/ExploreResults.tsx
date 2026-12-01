"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Place } from "@/lib/types";
import { pickNextJamaat, fmtClock } from "@/lib/jamaatPick";
import { TYPE_COLOR, TYPE_LABEL, fmtDistance } from "@/lib/typeStyle";
import { QUALITY_NOTE, SHORT_NOTE } from "@/lib/maplinks";
import { IconPhone } from "./ui/Icons";
import GoogleDirections from "./GoogleDirections";
import JamaatTimingPicker from "./JamaatTimingPicker";
const MOBILE_BATCH_SIZE = 80;
function telHref(phone?: string | null) {
  if (!phone || !/^[+\d][\d\s()-]{4,20}$/.test(phone)) return null;
  return `tel:${phone.replace(/[^\d+]/g, "")}`;
}
export function NearestJamaatCard({ jamaat, radius, places }: { jamaat: ReturnType<typeof pickNextJamaat>; radius: number; places: (Place & { _d?: number })[] }) {
  const { pick, friday, withTimes } = jamaat;
  if (pick) {
    const p = pick.place;
    const how = pick.reachableWalk ? `~${pick.walkMin} min walk` : `~${pick.driveMin} min drive`;
    const title = friday && pick.slot.kind === "jumuah" ? "Best for Jumu'ah" : "Next jamaat you can reach";
    const tel = telHref(p.phone);
    return (
      <section className="rounded-2xl border border-accent/25 bg-accent-soft p-4" data-testid="nearest-jamaat">
        <p className="text-xs font-semibold uppercase tracking-wide text-accent-text">{title}</p>
        <h3 className="mt-1 text-lg font-semibold tracking-tight">{p.name}</h3>
        <p className="text-sm text-ink-2">
          {pick.slot.label} at {fmtClock(pick.slot.mins)} · {fmtDistance(p._d)} · {how} · {pick.leftMin} min left
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {p.women_section && <span className="chip gap-1 text-xs text-accent-text">Women&apos;s area</span>}
          {p.wudu && <span className="chip gap-1 text-xs text-accent-text">Wudu</span>}
          {p.parking && <span className="chip gap-1 text-xs text-accent-text">Parking</span>}
        </div>
        <div className="mt-3 flex gap-2">
          <GoogleDirections place={p} className="btn btn-primary min-h-12 flex-1 text-center text-sm" icon />
          {tel ? <a href={tel} className="btn btn-secondary h-12 px-4 text-sm"><IconPhone className="h-4 w-4" /> Call</a> : <Link href={`/place/${p.slug}`} prefetch={false} className="btn btn-secondary h-12 px-4 text-sm">Details</Link>}
        </div>
        <p className="mt-2 text-xs text-ink-3">Community-reported jamaat time. Confirm locally. Travel time is an estimate.</p>
      </section>
    );
  }
  return (
    <section className="rounded-2xl border border-hairline bg-surface p-4" data-testid="nearest-jamaat-fallback">
      <p className="text-sm font-semibold">{friday ? "Jumu'ah timings near you" : "Jamaat timings near you"}</p>
      <p className="mt-1 text-sm text-ink-2">
        {withTimes === 0
          ? `No community jamaat times within ${radius} km yet. Open a nearby masjid and add or confirm the timing.`
          : "No upcoming community jamaat you can still reach right now. Browse nearest places below, or add a timing."}
      </p>
      <JamaatTimingPicker places={places} />
    </section>
  );
}

export function PlaceResults({ items, now }: { items: (Place & { _d?: number })[]; now: Date }) {
  const [limit, setLimit] = useState(MOBILE_BATCH_SIZE);
  const list = useRef<HTMLUListElement>(null);
  const firstNewIndex = useRef<number>(null);
  const shown = Math.min(limit, items.length);

  useEffect(() => {
    const index = firstNewIndex.current;
    if (index === null) return;
    firstNewIndex.current = null;
    const link = list.current?.children[index]?.querySelector("a");
    link?.focus({ preventScroll: true });
    link?.scrollIntoView({ block: "center" });
  }, [limit]);

  return (
    <>
      <ul ref={list} className="space-y-3">
        {items.slice(0, shown).map((p) => <PlaceCard key={p.id} p={p} now={now} />)}
      </ul>
      {items.length > MOBILE_BATCH_SIZE && (
        <div className="space-y-2 text-center">
          <p className="text-sm text-ink-2" role="status">
            Showing {shown.toLocaleString("en-IN")} of {items.length.toLocaleString("en-IN")} places
          </p>
          {shown < items.length && (
            <button
              type="button"
              className="btn btn-secondary min-h-12 w-full text-base"
              onClick={() => {
                firstNewIndex.current = shown;
                setLimit(shown + MOBILE_BATCH_SIZE);
              }}
            >
              Load more places
            </button>
          )}
        </div>
      )}
    </>
  );
}

function PlaceCard({ p, now }: { p: Place & { _d?: number }; now: Date }) {
  const tel = telHref(p.phone);
  const next = pickNextJamaat([{ ...p, _d: p._d ?? 0 }], now).pick;
  return (
    <li className="rounded-2xl border border-hairline bg-surface p-4 shadow-soft">
      <Link href={`/place/${p.slug}`} prefetch={false} className="block min-h-12 min-w-0">
        <div className="text-base font-semibold tracking-tight text-ink">{p.name}</div>
        <div className="mt-0.5 text-sm text-ink-2">
          {[TYPE_LABEL[p.type], p.area || p.city, p._d != null ? fmtDistance(p._d) : null].filter(Boolean).join(" · ")}
          {p.location_quality && SHORT_NOTE[p.location_quality] ? ` · ${SHORT_NOTE[p.location_quality]}` : ""}
        </div>
      </Link>
      {next && <p className="mt-1 text-sm text-accent-text">{next.slot.label} {fmtClock(next.slot.mins)} - community time</p>}
      <div className="mt-3 flex gap-2">
        <GoogleDirections place={p} className="btn btn-primary min-h-12 flex-1 text-center text-sm" icon />
        {tel ? (
          <a href={tel} className="btn btn-secondary h-12 min-w-[5.5rem] px-4 text-sm"><IconPhone className="h-4 w-4" /> Call</a>
        ) : (
          <Link href={`/place/${p.slug}`} prefetch={false} className="btn btn-secondary h-12 min-w-[5.5rem] px-4 text-sm">Details</Link>
        )}
      </div>
    </li>
  );
}

export function Selected({ p, onClose }: { p: Place; onClose: () => void }) {
  const note = p.location_quality ? QUALITY_NOTE[p.location_quality] : undefined;
  const tel = telHref(p.phone);
  return (
    <div className="rounded-2xl border border-hairline bg-surface p-3" data-testid="selected-place">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-sm font-medium text-ink-2">
            <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: TYPE_COLOR[p.type] }} aria-hidden="true" />
            {TYPE_LABEL[p.type]}
          </div>
          <div className="truncate text-base font-semibold">{p.name}</div>
          <div className="truncate text-sm text-ink-2">{[p.area, p.city].filter(Boolean).join(", ")}</div>
        </div>
        <button type="button" onClick={onClose} className="min-h-12 min-w-12 text-sm font-semibold text-accent-text" aria-label="Close selected place">Close</button>
      </div>
      {note && (p.location_quality === "approximate" || p.location_quality === "listing") && <p className="mt-2 text-sm text-warn">{note}</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        <GoogleDirections place={p} className="btn btn-primary min-h-12 px-4 text-sm" />
        {tel && <a href={tel} className="chip min-h-12 px-4 text-sm">Call</a>}
        <Link href={`/place/${p.slug}`} className="chip min-h-12 px-4 text-sm">Details</Link>
      </div>
    </div>
  );
}
