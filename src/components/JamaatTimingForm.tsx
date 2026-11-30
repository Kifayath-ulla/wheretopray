"use client";

import { useEffect, useRef } from "react";
import SubmissionForm from "./SubmissionForm";
import { IconChevron } from "./ui/Icons";

export default function JamaatTimingForm({ placeId, placeName }: { placeId: string; placeName: string }) {
  const details = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const revealTimingForm = () => {
      if (window.location.hash === "#jamaat-timings" && details.current) details.current.open = true;
    };
    revealTimingForm();
    window.addEventListener("hashchange", revealTimingForm);
    return () => window.removeEventListener("hashchange", revealTimingForm);
  }, []);

  return (
    <details ref={details} id="jamaat-timings" tabIndex={-1} className="card group scroll-mt-24 p-5">
      <summary className="flex cursor-pointer items-center justify-between font-semibold">Add jamaat timing <span className="text-ink-3 transition-transform group-open:rotate-90"><IconChevron /></span></summary>
      <div className="mt-4">
        <SubmissionForm kind="fix" placeId={placeId} placeName={placeName} timingOnly />
      </div>
    </details>
  );
}
