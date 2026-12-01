import type { Metadata } from "next";
import PrayerSettings from "@/components/PrayerSettings";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return <main className="mx-auto max-w-lg space-y-4 px-4 pb-8 pt-4"><h1 className="text-3xl font-bold tracking-tight">Settings</h1><PrayerSettings /></main>;
}
