import type { Metadata } from "next";
import SubmissionForm from "@/components/SubmissionForm";
import TimetableShare from "@/components/TimetableShare";
export const metadata: Metadata = { title: "Add a place", description: "Add a missing mosque, dargah, idgah or prayer room. Every suggestion is reviewed." };
export default function Add() {
  return (
    <main className="mx-auto max-w-xl space-y-4 px-4 pb-10 pt-6">
      <h1 className="page-title">Add a place</h1>
      <p className="text-[15px] text-ink-2">Place a pin, add a name and choose the type. Share times and facilities if you know them. No location access? Enter coordinates instead.</p>
      <SubmissionForm kind="new_place" />
      <details className="card group p-5">
        <summary className="cursor-pointer font-semibold">Share the masjid timetable (optional)</summary>
        <div className="mt-4"><TimetableShare /></div>
      </details>
    </main>
  );
}
