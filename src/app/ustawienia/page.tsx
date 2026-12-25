import type { Metadata } from "next";
import { SettingsView } from "./SettingsView";

export const metadata: Metadata = { title: "Ustawienia" };

export default function Page() {
  return <SettingsView />;
}
