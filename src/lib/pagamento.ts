/**
 * Forma de pagamento: é só um registo para a gestão. O dinheiro é recebido fora do sistema
 * (numerário, terminal Multibanco, MB Way…); aqui apenas se marca como o cliente pagou.
 */
import type { Currency, DB, FormaPagamento } from "./types";
import { totalVenda, vendasValidas } from "./balcao";
import { openSession, parseMoney, sessionTotal } from "./utils";

const FORMAS: Record<"PT" | "BR", { id: FormaPagamento; nome: string }[]> = {
  PT: [
    { id: "mbway", nome: "MB Way" },
    { id: "multibanco", nome: "Multibanco" },
    { id: "numerario", nome: "Numerário" },
    { id: "transferencia", nome: "Transferência" },
  ],
  BR: [
    { id: "pix", nome: "Pix" },
    { id: "cartao", nome: "Cartão" },
    { id: "numerario", nome: "Dinheiro" },
    { id: "transferencia", nome: "Transferência" },
  ],
};

export const formasPagamento = (moeda: Currency | undefined) => FORMAS[moeda === "EUR" ? "PT" : "BR"];

export const nomePagamento = (moeda: Currency | undefined, id: FormaPagamento | undefined) =>
  formasPagamento(moeda).find((f) => f.id === id)?.nome ?? [...FORMAS.PT, ...FORMAS.BR].find((f) => f.id === id)?.nome ?? "Sem registo";

/** Valor escrito pelo garçom ("12,50") em centavos; vazio = 0; mal escrito = null. */
export function lerValor(texto: string): number | null {
  const t = texto.trim();
  if (!t) return 0;
  return /^\d{1,6}([.,]\d{1,2})?$/.test(t) ? parseMoney(t) : null;
}

export type LinhaCaixa = { id: string; nome: string; mesas: number; balcao: number };

/** Recebido num dia, por forma de pagamento: mesas fechadas nesse dia e vendas ao balcão não anuladas. */
export function caixaDoDia(db: DB, dia: Date) {
  const doDia = (ts: number) => new Date(ts).toDateString() === dia.toDateString();
  const moeda = db.establishment.currency;
  const linhas = new Map<string, LinhaCaixa>(formasPagamento(moeda).map((f) => [f.id, { id: f.id, nome: f.nome, mesas: 0, balcao: 0 }]));
  const somar = (forma: FormaPagamento | undefined, campo: "mesas" | "balcao", valor: number) => {
    if (!valor) return;
    const id = forma ?? "sem";
    const l = linhas.get(id) ?? { id, nome: nomePagamento(moeda, forma), mesas: 0, balcao: 0 };
    l[campo] += valor;
    linhas.set(id, l);
  };
  for (const s of db.sessions) {
    if (!s.closedAt || !doDia(s.closedAt)) continue;
    if (s.pagamentos?.length) for (const p of s.pagamentos) somar(p.forma, "mesas", p.valor);
    else somar(undefined, "mesas", sessionTotal(db, s.id));
  }
  for (const v of vendasValidas(db)) if (doDia(v.createdAt)) somar(v.pagamento, "balcao", totalVenda(v));

  const lista = [...linhas.values()];
  const mesas = lista.reduce((s, l) => s + l.mesas, 0);
  const balcao = lista.reduce((s, l) => s + l.balcao, 0);
  // mesas ainda abertas: dinheiro que ainda não entrou na caixa
  const porReceber = db.tables.reduce((s, t) => {
    const aberta = openSession(db, t.id);
    return s + (aberta ? sessionTotal(db, aberta.id) : 0);
  }, 0);
  return { linhas: lista, mesas, balcao, total: mesas + balcao, porReceber };
}
