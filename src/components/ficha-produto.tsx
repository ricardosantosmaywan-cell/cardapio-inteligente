"use client";
/** Folha do produto do cardápio de encomendas (desenho do modelo de referência). */
import { useState } from "react";
import { Check, Minus, Plus, X } from "lucide-react";
import { Folha } from "@/components/folha";
import { palavras } from "@/lib/encomenda";
import { limpaEscolhas, maximoDoGrupo, obrigatorio, precoLinha, resumoGrupo, textoAlergenos, type Escolhas } from "@/lib/opcoes";
import type { DB, GrupoOpcoes, Product } from "@/lib/types";
import { money } from "@/lib/utils";

export function FichaProduto({
  db, product, onClose, onAdicionar,
}: {
  db: DB;
  product: Product;
  onClose: () => void;
  onAdicionar: (escolhas: Escolhas | undefined, qty: number, nota?: string) => void;
}) {
  const [escolhas, setEscolhas] = useState<Escolhas>({});
  const [qty, setQty] = useState(1);
  const [nota, setNota] = useState("");
  const p = palavras(db);
  const preco = precoLinha(product, escolhas);
  const alergenios = textoAlergenos(product);
  const categoria = db.categories.find((c) => c.id === product.categoryId)?.name;
  const grupos = product.optionGroups ?? [];
  const regra = (g: GrupoOpcoes) =>
    db.establishment.currency === "EUR" ? resumoGrupo(g).replace("Escolha", "Escolhe").replace("quantas quiser", "quantos quiseres") : resumoGrupo(g);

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
    <Folha nome={product.name} onClose={onClose}>
      <div className={`rf-foto-grande${product.photo ? "" : " sem"}`}>
        {product.photo ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={product.photo} alt="" /> : <span aria-hidden="true">{product.emoji}</span>}
        <button type="button" className="rf-fechar" aria-label="Fechar" onClick={onClose}><X size={18} aria-hidden="true" /></button>
      </div>
      <div className="rf-ficha">
        {categoria && <div className="rf-sobre">{categoria}</div>}
        <h2>{product.name}</h2>
        {product.description && <p className="rf-desc-grande">{product.description}</p>}
        {alergenios && <p className="rf-alerg">{alergenios}</p>}
        <b className="rf-preco-grande">{money(product.price)}</b>
      </div>

      {grupos.length > 0 && <h3 className="rf-sub">{p.monta}</h3>}
      <div className="rf-grupos">
        {grupos.map((g) => {
          const sel = escolhas[g.id] ?? [];
          const max = maximoDoGrupo(g);
          const radio = max === 1 && obrigatorio(g);
          return (
            <div key={g.id} className="rf-grupo" role="group" aria-label={g.name}>
              <div className="rf-linha-entre">
                <div><b>{g.name}</b><small>{regra(g)}</small></div>
                {obrigatorio(g) && <span className="rf-selo">Obrigatório</span>}
              </div>
              <div className="rf-pilulas">
                {g.options.map((o) => {
                  const marcado = sel.includes(o.id);
                  const cheio = !marcado && max > 1 && sel.length >= max;
                  return (
                    <label key={o.id} className={`rf-pilula${marcado ? " on" : ""}${cheio ? " cheio" : ""}`}>
                      <input type={radio ? "radio" : "checkbox"} name={`g-${g.id}`} checked={marcado} disabled={cheio} onChange={() => alternar(g, o.id)} />
                      {marcado && <Check size={14} strokeWidth={3} aria-hidden="true" />}
                      <span>{o.name}</span>
                      {o.price > 0 && <span className="extra">+ {money(o.price)}</span>}
                    </label>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div className="rf-obs">
        <label htmlFor="rf-obs">{p.observacao}</label>
        <textarea id="rf-obs" rows={2} maxLength={140} placeholder={p.exemploObs} value={nota} onChange={(e) => setNota(e.target.value)} />
      </div>

      <div className="rf-pe">
        {!preco.ok && <p className="rf-aviso" role="status">{preco.erro}</p>}
        <div className="rf-pe-linha">
          <div className="rf-contador grande">
            <button type="button" aria-label="Menos um" onClick={() => setQty((n) => Math.max(1, n - 1))}><Minus size={18} aria-hidden="true" /></button>
            <span aria-live="polite">{qty}</span>
            <button type="button" aria-label="Mais um" onClick={() => setQty((n) => Math.min(99, n + 1))}><Plus size={18} aria-hidden="true" /></button>
          </div>
          <button type="button" className="rf-botao" disabled={!preco.ok} onClick={() => preco.ok && onAdicionar(limpaEscolhas(escolhas), qty, nota.trim() || undefined)}>
            Adicionar • {money((preco.ok ? preco.total : product.price) * qty)}
          </button>
        </div>
      </div>
    </Folha>
  );
}
