"use client";
import { useState } from "react";
import { ClipboardList, Copy } from "lucide-react";
import { dadosDoCliente } from "@/lib/dados-cliente";
import type { PlanoId } from "@/lib/planos";

/** Botão que abre, no próprio ecrã, a lista dos dados a pedir ao lojista. */
export function DadosCliente({ plano, moeda, onCopiar }: { plano: PlanoId; moeda: "EUR" | "BRL"; onCopiar: (t: string) => void }) {
  const [aberto, setAberto] = useState(false);
  const texto = dadosDoCliente(plano, moeda);
  return (
    <div className="stack">
      <button type="button" className="btn sm" aria-expanded={aberto} onClick={() => setAberto((a) => !a)}>
        <ClipboardList className="icon" size={16} aria-hidden="true" />Dados a pedir ao cliente
      </button>
      {aberto && (
        <div className="stack" role="region" aria-label="Dados a pedir ao cliente" style={{ background: "var(--surface-2)", borderRadius: "var(--r-md)", padding: 14 }}>
          <div className="small" style={{ whiteSpace: "pre-wrap", maxHeight: 300, overflowY: "auto" }}>{texto.replaceAll("*", "") /* os asteriscos são o negrito do WhatsApp: ficam só na cópia */}</div>
          <button type="button" className="btn sm primary" onClick={() => onCopiar(texto)}><Copy className="icon" size={16} aria-hidden="true" />Copiar lista</button>
        </div>
      )}
    </div>
  );
}
