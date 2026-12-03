"use client";
import { Privacidade } from "@/components/legal";
import { ClientOnly } from "@/components/ui";

export default function Page() {
  return <ClientOnly><Privacidade /></ClientOnly>;
}
