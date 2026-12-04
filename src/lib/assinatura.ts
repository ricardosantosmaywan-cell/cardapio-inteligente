/**
 * Datas e situação da assinatura de uma loja. Funções puras, usadas pelo servidor (rotas /api/admin),
 * pelo modo local e pelo ecrã do /admin.
 *
 * Datas são texto `AAAA-MM-DD` (sem hora): "o dia do vencimento" não depende do fuso do computador.
 * Valores em centavos, na moeda da loja.
 */
export type Ciclo = "mensal" | "anual";
/** sem = sem vencimento registado · ok = em dia · breve = vence em até 7 dias · atraso = já venceu */
export type Situacao = "sem" | "ok" | "breve" | "atraso";

export const DIAS_AVISO = 7;
/** Período grátis de uma loja nova: o primeiro vencimento é esta quantidade de dias depois da entrada. */
export const DIAS_GRATIS = 30;

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

const utc = (iso: string) => {
  const m = ISO.exec(iso)!;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
};
const diasNoMes = (ano: number, mes0: number) => new Date(Date.UTC(ano, mes0 + 1, 0)).getUTCDate();
const pad = (n: number) => String(n).padStart(2, "0");

/** `AAAA-MM-DD` existente no calendário (rejeita 2026-02-30). */
export function dataValida(s: unknown): s is string {
  if (typeof s !== "string") return false;
  const m = ISO.exec(s);
  if (!m) return false;
  const [a, mes, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return mes >= 1 && mes <= 12 && d >= 1 && d <= diasNoMes(a, mes - 1);
}

/** Hoje, no relógio do computador, como `AAAA-MM-DD`. */
export const hojeISO = (agora = new Date()) => `${agora.getFullYear()}-${pad(agora.getMonth() + 1)}-${pad(agora.getDate())}`;

/** `AAAA-MM-DD` mais `n` dias. */
export const somaDias = (iso: string, n: number) => new Date(utc(iso) + n * 86_400_000).toISOString().slice(0, 10);

/** Dias de `de` até `ate` (negativo se `ate` for anterior). */
export const diasEntre = (de: string, ate: string) => Math.round((utc(ate) - utc(de)) / 86_400_000);

export function situacao(vence: string | null | undefined, hoje: string): Situacao {
  if (!vence || !dataValida(vence)) return "sem";
  const d = diasEntre(hoje, vence);
  if (d < 0) return "atraso";
  return d <= DIAS_AVISO ? "breve" : "ok";
}

/** Dias de atraso (0 se não está atrasada). */
export const diasAtraso = (vence: string | null | undefined, hoje: string) =>
  vence && dataValida(vence) ? Math.max(0, -diasEntre(hoje, vence)) : 0;

/**
 * Próximo vencimento depois de um pagamento: soma um mês (ou doze) mantendo o dia de cobrança.
 * Se o mês não tem esse dia (31 em fevereiro), usa o último dia do mês, sem perder o dia original nos meses seguintes.
 */
export function proximoVencimento(vence: string, ciclo: Ciclo, dia?: number | null): string {
  const m = ISO.exec(vence)!;
  const ano = Number(m[1]);
  const mes0 = Number(m[2]) - 1 + (ciclo === "anual" ? 12 : 1);
  const a = ano + Math.floor(mes0 / 12);
  const mm = ((mes0 % 12) + 12) % 12;
  const d = Math.min(dia && dia >= 1 && dia <= 31 ? dia : Number(m[3]), diasNoMes(a, mm));
  return `${a}-${pad(mm + 1)}-${pad(d)}`;
}

const locale = (moeda: string) => (moeda === "EUR" ? "pt-PT" : "pt-BR");

export function formatData(iso: string | null | undefined, moeda = "EUR") {
  if (!iso || !dataValida(iso)) return "—";
  return new Intl.DateTimeFormat(locale(moeda), { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" }).format(new Date(utc(iso)));
}

export function formatValor(centavos: number | null | undefined, moeda = "EUR") {
  if (centavos === null || centavos === undefined) return "—";
  return new Intl.NumberFormat(locale(moeda), { style: "currency", currency: moeda === "EUR" ? "EUR" : "BRL" }).format(centavos / 100);
}

/** Texto curto: "vence em 3 dias", "vence hoje", "5 dias em atraso". */
export function textoVencimento(vence: string | null | undefined, hoje: string) {
  const s = situacao(vence, hoje);
  if (s === "sem") return "sem vencimento";
  const d = diasEntre(hoje, vence!);
  if (d === 0) return "vence hoje";
  if (d > 0) return d === 1 ? "vence amanhã" : `vence em ${d} dias`;
  return `${-d} ${-d === 1 ? "dia" : "dias"} em atraso`;
}

/* ---------------------------------------------------------------- validação (servidor e modo local) */

export type EntradaAssinatura = {
  inicio?: string | null;
  dia?: number | null;
  vence?: string | null;
  /** em centavos */
  valor?: number | null;
  ciclo?: string;
};
export type DadosAssinatura = {
  assinatura_inicio?: string | null;
  assinatura_dia?: number | null;
  assinatura_vence?: string | null;
  assinatura_valor?: number | null;
  assinatura_ciclo?: Ciclo;
};

/** Confere os campos que vieram e devolve só os que mudam, com os nomes das colunas. */
export function validaAssinatura(i: EntradaAssinatura): { ok: true; dados: DadosAssinatura } | { ok: false; erro: string } {
  const dados: DadosAssinatura = {};
  for (const [campo, col] of [["inicio", "assinatura_inicio"], ["vence", "assinatura_vence"]] as const) {
    const v = i[campo];
    if (v === undefined) continue;
    if (v === null || v === "") dados[col] = null;
    else if (dataValida(v)) dados[col] = v;
    else return { ok: false, erro: `Data inválida (${campo === "inicio" ? "assinou em" : "próximo vencimento"}). Use um dia que exista no calendário.` };
  }
  if (i.dia !== undefined) {
    if (i.dia === null) dados.assinatura_dia = null;
    else if (Number.isInteger(i.dia) && i.dia >= 1 && i.dia <= 31) dados.assinatura_dia = i.dia;
    else return { ok: false, erro: "O dia do vencimento deve estar entre 1 e 31." };
  }
  if (i.valor !== undefined) {
    if (i.valor === null) dados.assinatura_valor = null;
    else if (Number.isInteger(i.valor) && i.valor >= 0 && i.valor <= 100_000_000) dados.assinatura_valor = i.valor;
    else return { ok: false, erro: "Valor inválido." };
  }
  if (i.ciclo !== undefined) {
    if (i.ciclo === "mensal" || i.ciclo === "anual") dados.assinatura_ciclo = i.ciclo;
    else return { ok: false, erro: "O ciclo deve ser mensal ou anual." };
  }
  return { ok: true, dados };
}

/**
 * Dia de vencimento por omissão: se a loja não tem um dia definido (nem vem um novo) mas tem data de início,
 * usa o dia em que assinou. É o que a ficha promete em "Vazio: usa o dia em que assinou".
 */
export function completaDia(
  dados: DadosAssinatura,
  atual: { assinatura_inicio: string | null; assinatura_dia: number | null },
): DadosAssinatura {
  const inicio = dados.assinatura_inicio !== undefined ? dados.assinatura_inicio : atual.assinatura_inicio;
  const dia = dados.assinatura_dia !== undefined ? dados.assinatura_dia : atual.assinatura_dia;
  if ((dia === null || dia === undefined) && inicio) return { ...dados, assinatura_dia: Number(inicio.slice(8, 10)) };
  return dados;
}

/** "29,90" ou "29.90" para centavos. Vazio = sem valor. Devolve NaN se não for número. */
export function parseValor(s: string): number | null {
  const t = s.trim().replace(/\s/g, "").replace(",", ".");
  if (!t) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return NaN;
  return Math.round(parseFloat(t) * 100);
}

export const valorParaCampo = (centavos: number | null | undefined) => (centavos === null || centavos === undefined ? "" : (centavos / 100).toFixed(2).replace(".", ","));
