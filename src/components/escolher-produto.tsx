"use client";
import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import { Modal, ProductThumb } from "@/components/ui";
import { limpaEscolhas, maximoDoGrupo, obrigatorio, precoLinha, resumoGrupo, textoAlergenos, type Escolhas } from "@/lib/opcoes";
import { money } from "@/lib/utils";
import type { GrupoOpcoes, Product } from "@/lib/types";

/**
 * Janela para escolher as opções de um produto antes de o pôr no pedido. Usada pelo cliente à mesa e pelo
 * garçom. O preço mostrado é só uma pré-visualização: quem manda é o servidor (mesma regra, `precoLinha`).
 */
export function EscolherProduto({
  product, onClose, onAdicionar, acao = "Adicionar",
}: {
  product: Product;
  onClose: () => void;
  onAdicionar: (escolhas: Escolhas | undefined, qty: number) => void;
  acao?: string;
}) {
  const [escolhas, setEscolhas] = useState<Escolhas>({});
  const [qty, setQty] = useState(1);
  const preco = precoLinha(product, escolhas);
  const alergenios = textoAlergenos(product);

  const alternar = (g: GrupoOpcoes, id: string) =>
    setEscolhas((x) => {
      const atual = x[g.id] ?? [];
      const max = maximoDoGrupo(g);
      let novo: string[];
      if (atual.includes(id)) novo = atual.filter((a) => a !== id);
      else if (max === 1) novo = [id];
      else if (atual.length >= max) return x;
      else novo = [...atual, id];
      return { ...x, [g.id]: g.options.map((o) => o.id).filter((i) => novo.includes(i)) }; // na ordem do cardápio
    });

  return (
    <Modal title={product.name} onClose={onClose}>
      <div className="row" style={{ alignItems: "flex-start" }}>
        <ProductThumb p={product} xl />
        <div className="grow stack" style={{ gap: 4 }}>
          {product.description && <span className="muted">{product.description}</span>}
          <b>{money(product.price)}</b>
          {alergenios && <span className="small muted">{alergenios}</span>}
        </div>
      </div>

      {(product.optionGroups ?? []).map((g) => {
        const sel = escolhas[g.id] ?? [];
        const max = maximoDoGrupo(g);
        const radio = max === 1 && obrigatorio(g);
        return (
          <fieldset key={g.id} className="stack" style={{ border: "1px solid var(--line)", borderRadius: 12, padding: 12, margin: 0, gap: 4 }}>
            <legend style={{ padding: "0 6px", fontWeight: 600 }}>{g.name}</legend>
            <div className="row between wrap">
              <span className="small muted">{resumoGrupo(g)}</span>
              {obrigatorio(g) && <span className="badge warn">Obrigatório</span>}
            </div>
            {g.options.map((o) => {
              const marcado = sel.includes(o.id);
              const cheio = !marcado && max > 1 && sel.length >= max;
              return (
                <label key={o.id} className="row between" style={{ minHeight: 44, opacity: cheio ? 0.5 : 1 }}>
                  <span className="row" style={{ gap: 10 }}>
                    <input type={radio ? "radio" : "checkbox"} name={`g-${g.id}`} checked={marcado} disabled={cheio} onChange={() => alternar(g, o.id)} />
                    {o.name}
                  </span>
                  {o.price > 0 && <span className="small">+ {money(o.price)}</span>}
                </label>
              );
            })}
          </fieldset>
        );
      })}

      <div className="row between wrap">
        <div className="stepper">
          <button type="button" onClick={() => setQty((n) => Math.max(1, n - 1))} aria-label="Menos um"><Minus size={16} aria-hidden="true" /></button>
          <span aria-live="polite">{qty}</span>
          <button type="button" onClick={() => setQty((n) => Math.min(99, n + 1))} aria-label="Mais um"><Plus size={16} aria-hidden="true" /></button>
        </div>
        <button className="btn primary grow" disabled={!preco.ok} onClick={() => preco.ok && onAdicionar(limpaEscolhas(escolhas), qty)}>
          {acao} · {money((preco.ok ? preco.total : product.price) * qty)}
        </button>
      </div>
      {!preco.ok && <p className="small muted" role="status">{preco.erro}</p>}
    </Modal>
  );
}
