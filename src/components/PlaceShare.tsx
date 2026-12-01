"use client";

import { useEffect, useState } from "react";

export default function PlaceShare({ name }: { name: string }) {
  const [canShare, setCanShare] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => { setCanShare(typeof navigator.share === "function"); }, []);
  async function copy() {
    try { await navigator.clipboard.writeText(window.location.href.split("#")[0]); setMessage("Link copied"); }
    catch { setMessage("Could not copy. Copy the address from your browser."); }
  }
  return <div className="flex flex-wrap items-center gap-3"><button type="button" className="btn btn-secondary min-h-11" onClick={copy}>Copy place link</button>{canShare && <button type="button" className="btn btn-tinted min-h-11" onClick={() => { navigator.share({ title: name, url: window.location.href.split("#")[0] }).catch(() => {}); }}>Share place</button>}<p role="status" className="text-sm text-ink-2">{message}</p></div>;
}
