"use client";
import { useServerInsertedHTML } from "next/navigation";
import { useRef } from "react";
import { THEME_SCRIPT } from "@/lib/theme";

export default function ThemeBootstrap() {
  const inserted = useRef(false);
  useServerInsertedHTML(() => {
    if (inserted.current) return null;
    inserted.current = true;
    return <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />;
  });
  return null;
}
