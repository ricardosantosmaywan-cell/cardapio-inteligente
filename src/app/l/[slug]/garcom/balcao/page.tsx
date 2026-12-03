"use client";
/** Venda rápida ao balcão: tocar nos produtos e na forma de pagamento. Sem mesa, sem cliente e sem cozinha. */
import Link from "next/link";
import { useState } from "react";
import { ChevronLeft, Minus, Plus } from "lucide-react";
import { EscolherProduto } from "@/components/escolher-produto";
import { useLoja } from "@/components/loja";
import { EmptyState, useToast } from "@/components/ui";
import { balcaoLigado, precisaCozinha, totalVenda, vendasValidas, vendeAoBalcao } from "@/lib/balcao";
import { chaveLinha, precoLinha, textoOpcoes, type Escolhas } from "@/lib/opcoes";
import { formasPagamento, nomePagamento } from "@/lib/pagamento";
import { anularVenda, useDB, venderAoBalcao } from "@/lib/store";
import type { FormaPagamento } from "@/lib/types";
import { hhmm, money } from "@/lib/utils";

type Linha = { productId: string; escolhas?: Escolhas; qty: number };

export default function Balcao() {
  const db = useDB();
  const { base } = useLoja();
  const toast = useToast();
  const [linhas, setLinhas] = useState<Record<string, Linha>>({});
  const [cat, setCat] = useState("");
  const [escolhendo, setEscolhendo] = useState<string | null>(null);

  if (!balcaoLigado(db)) {
    return (
      <main className="shell">
        <h1>Balcão</h1>
        <div className="card"><EmptyState title="A venda ao balcão está desligada" hint="O dono pode ligá-la no painel do dono, em Equipe." /></div>
      </main>
    );
  }

  const produtos = db.products.filter((p) => vendeAoBalcao(db, p));
  const cats = [...db.categories].sort((a, b) => a.order - b.order).filter((c) => produtos.some((p) => p.categoryId === c.id));
  const visiveis = cats.filter((c) => !cat || c.id === cat);
  const haNaCozinha = db.products.some((p) => precisaCozinha(db, p));

  const juntar = (productId: string, escolhas: Escolhas | undefined, qty: number) => {
    const chave = chaveLinha(productId, escolhas);
    setLinhas((x) => {
      const novo = Math.min(99, (x[chave]?.qty ?? 0) + qty);
      const r = { ...x };
      if (novo > 0) r[chave] = { productId, escolhas: x[chave]?.escolhas ?? escolhas, qty: novo };
      else delete r[chave];
      return r;
    });
  };

  const conta = Object.entries(linhas).map(([chave, l]) => {
    const p = db.products.find((x) => x.id === l.productId);
    const preco = p && vendeAoBalcao(db, p) ? precoLinha(p, l.escolhas) : null;
    return { chave, ...l, nome: p?.name ?? "Produto removido", preco: preco?.ok ? preco : null };
  });
  const total = conta.reduce((s, l) => s + (l.preco?.total ?? 0) * l.qty, 0);
  const podeFinalizar = conta.length > 0 && conta.every((l) => l.preco);

  const moeda = db.establishment.currency;
  const finalizar = (pagamento: FormaPagamento) => {
    if (!venderAoBalcao(conta.map(({ productId, escolhas, qty }) => ({ productId, escolhas, qty })), pagamento)) {
      return toast.show("Algum produto já não está disponível. Reveja a venda.");
    }
    toast.show(`Venda registada: ${money(total)} · ${nomePagamento(moeda, pagamento)}`);
    setLinhas({});
  };

  const hoje = new Date().toDateString();
  const deHoje = vendasValidas(db).filter((v) => new Date(v.createdAt).toDateString() === hoje);
  const aEscolher = escolhendo ? db.products.find((p) => p.id === escolhendo) : undefined;

  return (
    <main className="shell">
      <div className="mesa-head">
        <Link href={`${base}/garcom`} className="btn ghost" style={{ color: "var(--brand-strong)" }}><ChevronLeft className="icon" size={20} aria-hidden="true" />Mesas</Link>
        <h1>Balcão</h1>
      </div>

      {/* a conta fica no topo e presa ao ecrã: finalizar nunca obriga a procurar o botão */}
      <section className="card stack" aria-label="Venda atual" style={{ position: "sticky", top: 8, zIndex: 5, maxHeight: "55vh", overflowY: "auto" }}>
        {conta.length === 0 ? (
          <p className="muted">Toque num produto para começar a venda.</p>
        ) : (
          conta.map((l) => (
            <div key={l.chave} className="row wrap">
              <span className="grow">
                <b>{l.nome}</b>
                {l.preco?.escolhidas.length ? <span className="small muted" style={{ display: "block" }}>{textoOpcoes(l.preco.escolhidas)}</span> : null}
                {!l.preco && <span className="badge bad">Já não disponível</span>}
              </span>
              <div className="stepper">
                <button type="button" onClick={() => juntar(l.productId, l.escolhas, -1)} aria-label={`Menos um ${l.nome}`}><Minus size={16} aria-hidden="true" /></button>
                <span aria-live="polite">{l.qty}</span>
                <button type="button" onClick={() => juntar(l.productId, l.escolhas, 1)} aria-label={`Mais um ${l.nome}`}><Plus size={16} aria-hidden="true" /></button>
              </div>
              <b style={{ minWidth: 80, textAlign: "right" }}>{money((l.preco?.total ?? 0) * l.qty)}</b>
            </div>
          ))
        )}
        {/* um só toque: a forma de pagamento regista e finaliza a venda */}
        <div className="row between wrap">
          <b id="fp-titulo">Receber {money(total)} e finalizar:</b>
          {conta.length > 0 && <button className="btn sm ghost" onClick={() => setLinhas({})}>Limpar</button>}
        </div>
        <div className="grid" role="group" aria-labelledby="fp-titulo" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 8 }}>
          {formasPagamento(moeda).map((f) => (
            <button key={f.id} className="btn primary" disabled={!podeFinalizar} onClick={() => finalizar(f.id)}>{f.nome}</button>
          ))}
        </div>
      </section>

      {cats.length > 1 && (
        <div className="chips" role="group" aria-label="Categorias">
          <button className={`chip${!cat ? " on" : ""}`} aria-pressed={!cat} onClick={() => setCat("")}>Tudo</button>
          {cats.map((c) => <button key={c.id} className={`chip${cat === c.id ? " on" : ""}`} aria-pressed={cat === c.id} onClick={() => setCat(c.id)}>{c.name}</button>)}
        </div>
      )}

      {produtos.length === 0 && (
        <div className="card">
          <EmptyState title="Não há produtos para vender ao balcão" hint={haNaCozinha ? "Só se vende aqui o que não passa pela cozinha. O dono marca-o em Categorias (ex.: bebidas) ou em cada produto (ex.: coxinhas)." : "O dono precisa de criar produtos."} />
        </div>
      )}

      {visiveis.map((c) => (
        <section key={c.id} className="stack" style={{ gap: 10 }}>
          <h2>{c.name}</h2>
          <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 10 }}>
            {produtos.filter((p) => p.categoryId === c.id).map((p) => (
              <button
                key={p.id}
                className="btn"
                style={{ flexDirection: "column", height: "auto", minHeight: 88, padding: 12, gap: 4, whiteSpace: "normal" }}
                aria-label={`Vender ${p.name}`}
                onClick={() => (p.optionGroups?.length ? setEscolhendo(p.id) : juntar(p.id, undefined, 1))}
              >
                <span className="bold">{p.emoji} {p.name}</span>
                <span className="muted small">{money(p.price)}</span>
              </button>
            ))}
          </div>
        </section>
      ))}

      {haNaCozinha && produtos.length > 0 && <p className="muted small">Comida feita na cozinha não se vende aqui: abra uma mesa.</p>}

      {deHoje.length > 0 && (
        <section className="card stack" aria-label="Vendas de hoje">
          <div className="row between wrap">
            <h2>Vendas de hoje</h2>
            <b>{deHoje.length} · {money(deHoje.reduce((s, v) => s + totalVenda(v), 0))}</b>
          </div>
          {deHoje.slice(0, 10).map((v) => (
            <div key={v.id} className="row">
              <span className="muted small">{hhmm(v.createdAt)}</span>
              <span className="grow">{v.items.map((i) => `${i.qty}× ${i.name}`).join(", ")}</span>
              <span className="badge">{nomePagamento(moeda, v.pagamento)}</span>
              <b>{money(totalVenda(v))}</b>
              <button className="btn sm ghost" aria-label={`Anular venda das ${hhmm(v.createdAt)}`} onClick={() => confirm(`Anular a venda de ${money(totalVenda(v))}?`) && anularVenda(v.id)}>Anular</button>
            </div>
          ))}
        </section>
      )}

      {aEscolher && (
        <EscolherProduto
          product={aEscolher}
          onClose={() => setEscolhendo(null)}
          onAdicionar={(escolhas, qty) => {
            juntar(aEscolher.id, escolhas, qty);
            setEscolhendo(null);
          }}
        />
      )}
      {toast.node}
    </main>
  );
}
