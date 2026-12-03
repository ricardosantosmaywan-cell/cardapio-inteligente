"use client";
import { useState } from "react";
import { useDB } from "@/lib/store";
import { caixaDoDia } from "@/lib/pagamento";
import { locale, money, orderTotal } from "@/lib/utils";
import { totalVenda, vendasValidas } from "@/lib/balcao";

/** Valor de um campo de data ("AAAA-MM-DD") na hora local. */
const paraCampo = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function CaixaDoDia() {
  const db = useDB();
  const [campo, setCampo] = useState(() => paraCampo(new Date()));
  const dia = new Date(`${campo || paraCampo(new Date())}T12:00:00`);
  const c = caixaDoDia(db, dia);
  const hoje = dia.toDateString() === new Date().toDateString();
  return (
    <section className="card stack" aria-labelledby="cx-titulo">
      <div className="row between wrap">
        <h2 id="cx-titulo">Caixa do dia</h2>
        <input type="date" className="input" style={{ width: 190 }} aria-label="Dia da caixa" value={campo} max={paraCampo(new Date())} onChange={(e) => setCampo(e.target.value)} />
      </div>
      <div className="table-scroll">
        <table className="data">
          <thead><tr><th>Forma de pagamento</th><th>Mesas</th><th>Balcão</th><th>Total</th></tr></thead>
          <tbody>
            {c.linhas.map((l) => (
              <tr key={l.id}><td data-label="Forma">{l.nome}</td><td data-label="Mesas">{money(l.mesas)}</td><td data-label="Balcão">{money(l.balcao)}</td><td data-label="Total" className="bold">{money(l.mesas + l.balcao)}</td></tr>
            ))}
            <tr><td data-label="Forma" className="bold">Total do dia</td><td data-label="Mesas" className="bold">{money(c.mesas)}</td><td data-label="Balcão" className="bold">{money(c.balcao)}</td><td data-label="Total" className="bold">{money(c.total)}</td></tr>
          </tbody>
        </table>
      </div>
      {hoje && c.porReceber > 0 && <p className="muted small">Em mesas ainda abertas: {money(c.porReceber)} (entra na caixa quando a mesa for fechada).</p>}
    </section>
  );
}

export default function Relatorio() {
  const db = useDB();
  const orders = db.orders;

  const perDay = new Map<string, { n: number; total: number }>();
  const perProduct = new Map<string, { name: string; qty: number }>();
  const perTable = new Map<string, number>();

  for (const o of orders) {
    const day = new Date(o.createdAt).toLocaleDateString(locale());
    const d = perDay.get(day) ?? { n: 0, total: 0 };
    d.n += 1;
    d.total += orderTotal(o);
    perDay.set(day, d);
    for (const i of o.items.filter((x) => !x.cancelled)) {
      const p = perProduct.get(i.productId) ?? { name: i.name, qty: 0 };
      p.qty += i.qty;
      perProduct.set(i.productId, p);
    }
    const t = db.tables.find((x) => x.id === db.sessions.find((s) => s.id === o.sessionId)?.tableId);
    if (t) perTable.set(t.name, (perTable.get(t.name) ?? 0) + orderTotal(o));
  }

  // vendas ao balcão: contam nos produtos mais pedidos e têm o seu quadro por dia
  const balcao = new Map<string, { n: number; total: number }>();
  for (const v of vendasValidas(db)) {
    const day = new Date(v.createdAt).toLocaleDateString(locale());
    const d = balcao.get(day) ?? { n: 0, total: 0 };
    d.n += 1;
    d.total += totalVenda(v);
    balcao.set(day, d);
    for (const i of v.items) {
      const p = perProduct.get(i.productId) ?? { name: i.name, qty: 0 };
      p.qty += i.qty;
      perProduct.set(i.productId, p);
    }
  }

  const top = [...perProduct.values()].sort((a, b) => b.qty - a.qty).slice(0, 8);
  const tables = [...perTable.entries()].sort((a, b) => b[1] - a[1]);
  const max = top[0]?.qty || 1;

  return (
    <main className="shell">
      <h1>Relatório simples</h1>
      <p className="muted small">Valores informativos (estimativa), não substituem a faturação do estabelecimento.</p>
      <CaixaDoDia />
      <div className="grid two">
        <section className="card stack">
          <h2>Pedidos das mesas por dia</h2>
          <table className="data">
            <thead><tr><th>Dia</th><th>Pedidos</th><th>Valor estimado</th></tr></thead>
            <tbody>
              {[...perDay.entries()].map(([d, v]) => <tr key={d}><td data-label="Dia">{d}</td><td data-label="Pedidos">{v.n}</td><td data-label="Valor estimado">{money(v.total)}</td></tr>)}
              {perDay.size === 0 && <tr><td colSpan={3} className="muted">Sem pedidos ainda.</td></tr>}
            </tbody>
          </table>
        </section>
        {balcao.size > 0 && (
          <section className="card stack">
            <h2>Balcão por dia</h2>
            <table className="data">
              <thead><tr><th>Dia</th><th>Vendas</th><th>Valor estimado</th></tr></thead>
              <tbody>
                {[...balcao.entries()].map(([d, v]) => <tr key={d}><td data-label="Dia">{d}</td><td data-label="Vendas">{v.n}</td><td data-label="Valor estimado">{money(v.total)}</td></tr>)}
              </tbody>
            </table>
          </section>
        )}
        <section className="card stack">
          <h2>Mesas com mais consumo</h2>
          <table className="data">
            <thead><tr><th>Mesa</th><th>Valor estimado</th></tr></thead>
            <tbody>
              {tables.map(([n, v]) => <tr key={n}><td data-label="Mesa">{n}</td><td data-label="Valor estimado">{money(v)}</td></tr>)}
              {tables.length === 0 && <tr><td colSpan={2} className="muted">Sem dados.</td></tr>}
            </tbody>
          </table>
        </section>
        <section className="card stack">
          <h2>Produtos mais pedidos</h2>
          {top.map((p) => (
            <div key={p.name} className="stack" style={{ gap: 4 }}>
              <div className="row between"><span>{p.name}</span><b>{p.qty}</b></div>
              <div style={{ background: "var(--line)", borderRadius: 6, height: 8 }}>
                <div style={{ width: `${(p.qty / max) * 100}%`, background: "var(--brand)", height: 8, borderRadius: 6 }} />
              </div>
            </div>
          ))}
          {top.length === 0 && <p className="muted">Sem dados.</p>}
        </section>
      </div>
    </main>
  );
}
