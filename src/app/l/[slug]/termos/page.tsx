"use client";
import { Termos } from "@/components/legal";
import { ClientOnly } from "@/components/ui";

export default function Page() {
  return <ClientOnly><Termos /></ClientOnly>;
}
