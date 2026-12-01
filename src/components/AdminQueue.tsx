"use client";
import { useEffect, useRef, useState } from "react";
import type { Submission } from "@/lib/data";
import { submissionDiff, submissionPoint, type QueueSubmission } from "@/lib/submissionDiff";
import PlaceSpot from "./PlaceSpotLazy";

function QueueCard({ item: s, busy, act, viewPhoto }: { item: QueueSubmission; busy: boolean; act: (id: string, status: Submission["status"]) => void; viewPhoto: (path: string) => void }) {
  const [mapOpen, setMapOpen] = useState(false);
  const diff = submissionDiff(s);
  const point = submissionPoint(s);
  const name = s.current_place?.name ?? String(s.payload.name ?? s.payload.place_name ?? s.place_id ?? "Unknown place");
  return <article className="card min-w-0 space-y-4 p-4 sm:p-5" data-testid="queue-card">
    <header className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><p className="eyebrow text-accent-text">{s.kind === "new_place" ? "New place" : s.kind === "fix" ? "Correction" : "Timetable"}</p><h3 className="break-words text-lg font-semibold">{name}</h3><p className="text-xs text-ink-3">{new Date(s.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</p></div><span className="chip text-xs capitalize">{s.status}</span></header>
    {s.current_place && <a className="link text-sm" href={`/place/${s.current_place.slug}`} target="_blank" rel="noreferrer">Open current listing</a>}
    {s.kind !== "new_place" && !s.current_place && <p className="rounded-xl bg-warn-soft p-3 text-sm text-warn">Current listing not found. Check the place before approving.</p>}
    {s.payload.issue != null && <p className="text-sm"><b>Reported issue:</b> {String(s.payload.issue)}</p>}
    {diff.length > 0 ? <div className="overflow-x-auto"><table className="w-full table-fixed text-left text-sm" data-testid="submission-diff"><thead><tr className="border-b border-hairline text-xs text-ink-3"><th className="w-1/4 py-2 pr-2">Field</th><th className="py-2 pr-2">Current</th><th className="py-2">Suggested</th></tr></thead><tbody>{diff.map((row) => <tr key={row.key} className="border-b border-hairline align-top"><th className="break-words py-3 pr-2 font-medium capitalize">{row.label}</th><td className="break-words py-3 pr-2 text-ink-2">{row.before}</td><td className="break-words py-3 text-accent-text">{row.after}{row.manual && <span className="mt-1 block text-xs text-ink-2">Apply in Edit places before approving.</span>}</td></tr>)}</tbody></table></div> : <p className="text-sm text-ink-2">No structured changes. Read the details below.</p>}
    {s.payload.notes != null && <div className="rounded-xl bg-surface-2 p-3 text-sm"><h4 className="font-semibold">Contributor details</h4><p className="mt-1 whitespace-pre-wrap break-words">{String(s.payload.notes)}</p></div>}
    {s.payload.contact != null && <p className="break-words text-sm text-ink-2">Contact: {String(s.payload.contact)}</p>}
    {(s.payload.issue === "Facilities" || s.payload.issue === "Wrong type") && <p className="text-sm text-warn">Apply the requested correction in Edit places below before approving. Approval alone does not update facilities or type.</p>}
    {point ? <details onToggle={(e) => setMapOpen(e.currentTarget.open)}><summary className="min-h-11 cursor-pointer content-center text-sm font-medium">{point.proposed ? "Suggested" : "Current"} map pin ({point.lat.toFixed(6)}, {point.lng.toFixed(6)})</summary>{mapOpen && <PlaceSpot lat={point.lat} lng={point.lng} name={name} color="#0b6e4f" />}</details> : <p className="text-sm text-ink-2">No map pin supplied.</p>}
    {s.kind === "timetable" && <div className="flex flex-wrap gap-2 text-sm">{typeof s.payload.link === "string" && /^https?:\/\//.test(s.payload.link) && <a className="chip" href={s.payload.link} target="_blank" rel="noopener noreferrer nofollow">Open link</a>}{typeof s.payload.photo_path === "string" && <button className="chip" onClick={() => viewPhoto(String(s.payload.photo_path))}>View photo</button>}<p className="text-ink-2">Copy the times in with Edit places below, then approve.</p></div>}
    <div className="flex gap-2"><button disabled={busy || s.status === "approved"} onClick={() => act(s.id, "approved")} className="btn btn-primary min-h-12">{busy ? "Saving..." : "Approve"}</button><button disabled={busy || s.status === "rejected"} onClick={() => act(s.id, "rejected")} className="btn btn-secondary min-h-12">Reject</button></div>
    {s.status === "approved" && <p className="text-xs text-ink-2">Rejecting changes the review status. For published records, also check Edit places to undo any changes.</p>}
  </article>;
}

export default function AdminQueue() {
  const [token, setToken] = useState("");
  const [items, setItems] = useState<QueueSubmission[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState("pending");
  const [err, setErr] = useState("");
  const queueRef = useRef<HTMLDivElement>(null);
  useEffect(() => { setToken(sessionStorage.getItem("wtp_admin") ?? ""); }, []);
  useEffect(() => { if (err) queueRef.current?.scrollIntoView({ block: "start" }); }, [err]);

  async function load(tk = token) {
    setBusy(true); setErr("");
    try {
      const r = await fetch("/api/submissions", { headers: { "x-admin-token": tk }, cache: "no-store" });
      if (!r.ok) { setErr(r.status === 429 ? "Too many wrong attempts. Wait 15 minutes." : r.status === 401 ? "Wrong token" : "Could not load queue. Try again."); setItems(null); return; }
      sessionStorage.setItem("wtp_admin", tk); setItems(await r.json());
    } catch { setErr("Could not load queue. Check your connection and try again."); }
    finally { setBusy(false); }
  }
  async function act(id: string, status: Submission["status"]) {
    setBusy(true); setErr("");
    try {
      const r = await fetch(`/api/submissions/${id}`, { method: "PATCH", headers: { "x-admin-token": token, "content-type": "application/json" }, body: JSON.stringify({ status }) });
      if (!r.ok) { setErr((await r.json().catch(() => ({}))).error ?? "Could not save review. Try again."); return; }
      await load();
    } catch { setErr("Could not save review. Check your connection and try again."); }
    finally { setBusy(false); }
  }
  async function viewPhoto(path: string) {
    try {
    const r = await fetch(`/api/admin/timetable/${encodeURIComponent(path)}`, { headers: { "x-admin-token": token } });
    if (!r.ok) { setErr("Could not load photo"); return; }
    window.open(URL.createObjectURL(await r.blob()), "_blank", "noopener");
    } catch { setErr("Could not load photo. Try again."); }
  }
  return (
    <div ref={queueRef} className="scroll-mt-20 space-y-4">
      <div className="flex gap-2">
        <input type="password" value={token} onChange={(e) => setToken(e.target.value)} aria-label="Admin token" placeholder="Admin token" className="h-12 min-w-0 flex-1 px-4 text-[15px]" />
        <button disabled={busy} onClick={() => load()} className="btn btn-primary text-sm">Load queue</button>
      </div>
      {err && <p role="alert" className="text-sm text-danger">{err}</p>}
      {items && <label className="flex items-center gap-3 text-sm">Show<select className="h-12 px-3" value={filter} onChange={(e) => setFilter(e.target.value)}><option value="pending">Pending ({items.filter((s) => s.status === "pending").length})</option><option value="all">All submissions</option><option value="approved">Approved</option><option value="rejected">Rejected</option></select></label>}
      {items && items.length === 0 && <p className="text-sm text-ink-3">Queue is empty.</p>}
      {items && items.length > 0 && !items.some((s) => filter === "all" || s.status === filter) && <p className="text-sm text-ink-2">No {filter} submissions.</p>}
      {items?.filter((s) => filter === "all" || s.status === filter).map((s) => <QueueCard key={s.id} item={s} busy={busy} act={act} viewPhoto={viewPhoto} />)}
    </div>
  );
}
