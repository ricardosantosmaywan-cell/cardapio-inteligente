"use client";
/** O endereço do cardápio de encomendas, para o dono copiar e divulgar. */
import Link from "next/link";
import { Copy, ExternalLink, MessageCircle, QrCode } from "lucide-react";
import { useLoja } from "@/components/loja";
import { useToast } from "@/components/ui";
import { REMOTE } from "@/lib/supabase";
import { useDB } from "@/lib/store";

/** Nas lojas em que a página inicial já é o cardápio, o endereço é o curto; nas outras, o /pedir. */
export function useUrlCardapio() {
  const { slug, temModulo } = useLoja();
  const origem = typeof window === "undefined" ? "" : window.location.origin;
  return `${origem}/l/${slug}${REMOTE || !temModulo("mesa") ? "" : "/pedir"}`;
}

export function LinkCardapio({ comAtalhoQr }: { comAtalhoQr?: boolean }) {
  const { base } = useLoja();
  const db = useDB();
  const toast = useToast();
  const url = useUrlCardapio();

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast.show("Link copiado ✅");
    } catch {
      toast.show("Não deu para copiar. Selecione o link e copie à mão.");
    }
  };

  return (
    <section className="card stack no-print" aria-label="Link do cardápio">
      <h2>Link do seu cardápio</h2>
      <p className="small muted">Envie aos clientes, ponha nas redes sociais ou no Google. Quem abrir pode ver o cardápio e pedir pelo WhatsApp.</p>
      <input className="input" readOnly value={url} aria-label="Endereço do cardápio" onFocus={(e) => e.target.select()} />
      {!db.establishment.whatsapp && <div className="alert warn">Falta o número de WhatsApp no Perfil da loja: sem ele os clientes veem o cardápio mas não conseguem enviar pedidos.</div>}
      <div className="row wrap" style={{ gap: 8 }}>
        <button type="button" className="btn primary" onClick={copiar}><Copy className="icon" size={18} aria-hidden="true" />Copiar link</button>
        <a className="btn" href={url} target="_blank" rel="noreferrer"><ExternalLink className="icon" size={18} aria-hidden="true" />Abrir cardápio</a>
        <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(`${db.establishment.name}: veja o cardápio e peça aqui ${url}`)}`} target="_blank" rel="noreferrer"><MessageCircle className="icon" size={18} aria-hidden="true" />Partilhar no WhatsApp</a>
        {comAtalhoQr && <Link className="btn" href={`${base}/dono/divulgar`}><QrCode className="icon" size={18} aria-hidden="true" />QR code e cartaz</Link>}
      </div>
      {toast.node}
    </section>
  );
}
