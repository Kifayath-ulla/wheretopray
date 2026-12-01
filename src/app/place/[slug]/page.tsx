import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { repo } from "@/lib/data";
import PrayerTimes from "@/components/PrayerTimes";
import CommunityJamaat from "@/components/CommunityJamaat";
import SubmissionForm from "@/components/SubmissionForm";
import TimetableShare from "@/components/TimetableShare";
import PlaceShare from "@/components/PlaceShare";
import { compassPoint, qiblaBearing, KAABA } from "@/lib/qibla";
import { distanceKm } from "@/lib/geo";
import { SOURCES } from "@/lib/sources";
import { provenanceText } from "@/lib/trust";
import { placeMetadata } from "@/lib/placeMetadata";
import { TYPE_COLOR, TYPE_LABEL } from "@/lib/typeStyle";
import { ACCESS_LABEL } from "@/lib/types";
import PlaceSpot from "@/components/PlaceSpotLazy";
import { mapLinks } from "@/lib/maplinks";
import DistanceFromMe from "@/components/DistanceFromMe";
import { IconBack, IconChevron } from "@/components/ui/Icons";
import GoogleDirections from "@/components/GoogleDirections";
import { googleDirectionsUrl } from "@/lib/directions";
import { jamaatPrefill } from "@/lib/jamaatPick";

export const revalidate = 60;
export const dynamicParams = true;
type Props = { params: Promise<{ slug: string }> };

export async function generateStaticParams() { return []; }
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await repo.getPlace((await params).slug);
  return p ? placeMetadata(p) : {};
}

export default async function PlacePage({ params }: Props) {
  const p = await repo.getPlace((await params).slug);
  if (!p) notFound();
  const qb = qiblaBearing(p.lat, p.lng);
  const qiblaHref = { pathname: "/qibla", query: { place: p.slug } };
  const srcIds = p.source_ids ?? { [p.source]: [p.source_id] };
  const kaabaKm = Math.round(distanceKm(p.lat, p.lng, KAABA.lat, KAABA.lng));
  const color = TYPE_COLOR[p.type];
  const ml = googleDirectionsUrl(p) ? mapLinks(p) : null;
  const prefill = jamaatPrefill(p);
  const prov = provenanceText(p);
  const facilities = ([["Women's area", p.women_section], ["Wudu", p.wudu], ["Parking", p.parking], ["Wheelchair", p.wheelchair]] as const).filter(([, v]) => typeof v === "boolean");
  const hasVisiting = p.access || p.access_notes || p.opening_hours;
  return (
    <main className="mx-auto max-w-2xl space-y-5 px-4 pb-10 pt-4">
      <Link href="/" prefetch={false} className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-accent-text"><IconBack /> Find places</Link>
      <section className="card animate-sheet overflow-hidden" aria-labelledby="place-name">
        <div className="h-1" style={{ background: color }} />
        <div className="space-y-4 p-5 sm:p-6">
          <div>
            <h1 id="place-name" className="text-[2rem] font-bold leading-tight tracking-tight sm:text-4xl">{p.name}</h1>
            {p.name_local && <p className="mt-1 text-lg text-ink-2">{p.name_local}</p>}
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-ink-2"><span className="chip gap-1.5"><span className="inline-block h-2 w-2 rounded-full" style={{ background: color }} aria-hidden="true" />{TYPE_LABEL[p.type]}</span><span>{p.area ? `${p.area}, ` : ""}{p.city}</span><DistanceFromMe lat={p.lat} lng={p.lng} /></div>
            {p.address && <p className="mt-2 text-sm text-ink-3">{p.address}</p>}
          </div>
          <GoogleDirections place={p} className="btn btn-primary min-h-12 w-full py-3 text-base sm:w-auto" icon />
          {ml && <details className="text-sm"><summary className="inline-flex min-h-11 cursor-pointer items-center gap-2 font-medium text-ink-2">Other maps <IconChevron /></summary><div className="flex flex-wrap gap-2"><a className="btn btn-secondary min-h-11" href={ml.appleDir} target="_blank" rel="noreferrer">Apple Maps</a><a className="btn btn-secondary min-h-11" href={ml.osmDir} target="_blank" rel="noreferrer">OpenStreetMap</a></div></details>}
        </div>
      </section>

      <CommunityJamaat place={p} prefill={prefill} />
      <PrayerTimes lat={p.lat} lng={p.lng} />

      {(facilities.length > 0 || p.denomination || hasVisiting) && <section className="card p-5" data-testid="facilities">
        <h2 className="mb-3 text-lg font-semibold">Facilities &amp; visiting</h2>
        {facilities.length > 0 && <dl className="grid grid-cols-2 gap-2 text-sm">{facilities.map(([label, value]) => <div key={label} className="rounded-2xl bg-surface-2 px-3 py-2.5"><dt className="text-xs text-ink-3">{label}</dt><dd className={`font-medium ${value ? "text-accent-text" : ""}`}>{value ? "Yes" : "No"}</dd></div>)}</dl>}
        <dl className="mt-3 grid gap-2 text-sm" data-testid="visiting">
          {p.access && <div><dt className="text-xs text-ink-3">Who can pray here</dt><dd className="font-medium">{ACCESS_LABEL[p.access]}</dd></div>}
          {p.access_notes && <div><dt className="text-xs text-ink-3">How to get in</dt><dd className="whitespace-pre-line">{p.access_notes}</dd></div>}
          {p.opening_hours && <div><dt className="text-xs text-ink-3">Opening hours</dt><dd>{p.opening_hours}</dd></div>}
          {p.denomination && <div><dt className="text-xs text-ink-3">Denomination</dt><dd>{p.denomination}</dd></div>}
        </dl>
      </section>}

      <section className="card space-y-3 p-5 text-sm" data-testid="provenance">
        <div><h2 className="font-semibold">{prov.title}</h2><p className="mt-1 text-ink-2">{prov.body}</p></div>
        <div className="flex flex-wrap gap-2">
          {p.phone && /^[+\d][\d\s()-]{4,20}$/.test(p.phone) && <a className="btn btn-secondary min-h-11" href={`tel:${p.phone.replace(/[^\d+]/g, "")}`}>Call</a>}
          {p.website && /^https?:\/\//i.test(p.website) && <a className="btn btn-secondary min-h-11" href={p.website} target="_blank" rel="noopener noreferrer nofollow">Website</a>}
        </div>
        <details className="group border-t border-hairline pt-2" id="report-fix">
          <summary className="flex min-h-11 cursor-pointer items-center justify-between font-semibold">Something wrong? Report a fix <span className="text-ink-3 transition-transform group-open:rotate-90"><IconChevron /></span></summary>
          <div className="mt-4"><SubmissionForm kind="fix" placeId={p.id} placeName={p.name} point={{ lat: p.lat, lng: p.lng }} /></div>
        </details>
      </section>

      <section className="card flex items-center gap-4 p-5" data-testid="qibla">
        <svg width="64" height="64" viewBox="-38 -38 76 76" aria-label={`Prayer direction ${qb.toFixed(0)} degrees`} className="shrink-0">
          <circle r="36" fill="var(--surface-2)" /><text y="-18" textAnchor="middle" fontSize="8" fill="var(--text-2)" fontWeight="700">N</text>
          <g transform={`rotate(${qb.toFixed(1)})`}><path d="M0,-27 L5,-8 L0,-11 L-5,-8 Z" fill="var(--accent)" /><line y1="-8" y2="14" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" /></g><circle r="2.5" fill="var(--text)" />
        </svg>
        <div className="min-w-0 text-sm"><h2 className="font-semibold">Qibla from this place</h2><p className="text-2xl font-semibold tracking-tight">{qb.toFixed(0)}° <span className="text-base font-normal text-ink-2">{compassPoint(qb)}</span></p><p className="text-ink-2">Find north with a compass, then turn clockwise {qb.toFixed(0)}°. Kaaba is {kaabaKm.toLocaleString()} km away.</p>{p.type === "prayer_room" && <p className="mt-1 text-xs text-ink-3">Check for a Qibla marker in the prayer room.</p>}<Link href={qiblaHref} prefetch={false} className="inline-flex min-h-11 items-center font-medium text-accent-text underline">Open Qibla guide</Link></div>
      </section>
      {ml && <PlaceSpot lat={p.lat} lng={p.lng} name={p.name} quality={p.location_quality} color={color} />}

      <section className="card space-y-3 p-5"><h2 className="text-lg font-semibold">Share this place</h2><PlaceShare name={p.name} /><details className="group border-t border-hairline pt-2"><summary className="flex min-h-11 cursor-pointer items-center justify-between text-sm font-semibold">Share the masjid timetable <span className="text-ink-3 transition-transform group-open:rotate-90"><IconChevron /></span></summary><div className="mt-4"><TimetableShare placeId={p.id} placeName={p.name} /></div></details></section>
      <p className="px-1 text-xs text-ink-3">Sources: {Object.entries(srcIds).map(([s, ids], i) => { const meta = SOURCES[s] ?? { label: s, license: "", url: () => null }; const u = ids[0] ? meta.url(ids[0]) : null; return <span key={s}>{i > 0 && "; "}{u ? <a href={u} className="underline" target="_blank" rel="noreferrer">{meta.label}</a> : meta.label} ({meta.license})</span>; })}. Area names © OpenStreetMap contributors. {prov.dateLabel} {p.last_verified.slice(0, 10)}.</p>
    </main>
  );
}
