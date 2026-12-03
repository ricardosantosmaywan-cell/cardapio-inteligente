"use client";
import { QuadroCozinha } from "@/components/quadro-cozinha";
import { useLoja } from "@/components/loja";
import { useCozinha } from "@/lib/cozinha";

export default function Cozinha() {
  const { slug } = useLoja();
  return <QuadroCozinha k={useCozinha(slug)} />;
}
