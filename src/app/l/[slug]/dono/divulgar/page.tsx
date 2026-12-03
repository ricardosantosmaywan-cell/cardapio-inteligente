"use client";
import QRCode from "qrcode";
import { Download, Printer } from "lucide-react";
import { LinkCardapio, useUrlCardapio } from "@/components/link-cardapio";
import { useLoja } from "@/components/loja";
import { Qr } from "@/components/ui";
import { useDB } from "@/lib/store";

export default function Divulgar() {
  const { slug } = useLoja();
  const db = useDB();
  const url = useUrlCardapio();

  const baixar = async () => {
    const a = document.createElement("a");
    a.href = await QRCode.toDataURL(url, { margin: 2, width: 800 });
    a.download = `qr-cardapio-${slug}.png`;
    a.click();
  };

  return (
    <main className="shell">
      <h1 className="no-print">Link e QR do cardápio</h1>
      <LinkCardapio />
      <section className="card stack no-print" style={{ alignItems: "center", textAlign: "center" }} aria-label="QR code do cardápio">
        <h2>QR code</h2>
        <p className="small muted">Para o balcão, a montra, os sacos de entrega ou os panfletos.</p>
        <Qr value={url} alt="QR code do cardápio" />
        <div className="row wrap" style={{ gap: 8, justifyContent: "center" }}>
          <button type="button" className="btn" onClick={baixar}><Download className="icon" size={18} aria-hidden="true" />Baixar imagem</button>
          <button type="button" className="btn" onClick={() => window.print()}><Printer className="icon" size={18} aria-hidden="true" />Imprimir cartaz</button>
        </div>
      </section>

      <div className="print-grid" style={{ display: "none", gridTemplateColumns: "1fr" }}>
        <div className="print-card cartaz">
          <h2 style={{ fontSize: "2.4rem" }}>{db.establishment.name}</h2>
          <p style={{ margin: "10px 0 18px", fontSize: "1.3rem" }}>Aponte a câmara para ver o cardápio e pedir pelo WhatsApp</p>
          <Qr value={url} alt="QR code do cartaz" />
          <p style={{ marginTop: 18, wordBreak: "break-all" }}>{url}</p>
        </div>
      </div>
    </main>
  );
}
