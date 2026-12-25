import type { Metadata } from "next";
import { Organizer } from "./Organizer";

export const metadata: Metadata = { title: "Organizer" };

export default function Page() {
  return <Organizer />;
}
