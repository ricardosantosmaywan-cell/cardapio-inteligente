"use client";
import { CardapioDelivery } from "@/components/cardapio-delivery";
import { RequerModulo } from "@/components/loja";
import { ClientOnly } from "@/components/ui";

export default function Pedir() {
  return (
    <ClientOnly>
      <RequerModulo modulo="whatsapp" publico>
        <CardapioDelivery />
      </RequerModulo>
    </ClientOnly>
  );
}
