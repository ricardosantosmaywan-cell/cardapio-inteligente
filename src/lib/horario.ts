/**
 * Horário de funcionamento e estado da loja (aberta ou fechada agora). Funções puras.
 *
 * O fuso vem da moeda da loja, como no servidor (euro = Lisboa, real = São Paulo), para o cliente e o
 * dono verem a mesma hora, esteja o computador onde estiver.
 */
import type { Currency, DiaHorario, Faixa } from "./types";

export const NOMES_DIA = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
export const NOMES_DIA_CURTO = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
/** Ordem em que o dono vê a semana: segunda a domingo. */
export const ORDEM_SEMANA = [1, 2, 3, 4, 5, 6, 0];

export const fusoDaLoja = (currency?: Currency) => (currency === "EUR" ? "Europe/Lisbon" : "America/Sao_Paulo");

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;
export const horaValida = (s: unknown): s is string => typeof s === "string" && HHMM.test(s);

export const emMinutos = (s: string) => {
  const [h, m] = s.split(":").map(Number);
  return h * 60 + m;
};
const deMinutos = (n: number) => `${String(Math.floor(n / 60) % 24).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;

/** Horário por omissão quando o dono liga o horário pela primeira vez: todos os dias, das 11:00 às 23:00. */
export const horariosPadrao = (): DiaHorario[] => Array.from({ length: 7 }, () => ({ open: true, slots: [{ start: "11:00", end: "23:00" }] }));

/** Dia da semana (0 = domingo) e minutos desde a meia-noite, no fuso dado. */
export function agoraNoFuso(agora: Date, tz: string): { dia: number; minutos: number } {
  const partes = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(agora);
  const get = (t: string) => partes.find((p) => p.type === t)?.value ?? "";
  const dia = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
  return { dia, minutos: Number(get("hour")) * 60 + Number(get("minute")) };
}

/** Faixa em minutos. Fim "00:00" conta como meia-noite do dia seguinte; fim anterior ao início atravessa a meia-noite. */
function limites(f: Faixa): { ini: number; fim: number } {
  const ini = emMinutos(f.start);
  let fim = emMinutos(f.end);
  if (fim <= ini) fim += 1440;
  return { ini, fim };
}

const ehVinteQuatroHoras = (f: Faixa) => f.start === "00:00" && (f.end === "23:59" || f.end === "00:00" || f.end === "24:00");

export type EstadoLoja = {
  /** false = a loja ainda não tem horário definido (não se sabe se abre) */
  definido: boolean;
  aberta: boolean;
  /** "Aberto até 23:00", "Fechado · abre às 18:00", "Fechada temporariamente"… */
  texto: string;
};

export function estadoLoja(
  est: { currency?: Currency; hours?: DiaHorario[]; closedNow?: boolean },
  agora: Date = new Date(),
): EstadoLoja {
  if (est.closedNow) return { definido: true, aberta: false, texto: "Fechada temporariamente" };
  if (!est.hours || est.hours.length !== 7) return { definido: false, aberta: true, texto: "Horário não definido" };

  const { dia, minutos } = agoraNoFuso(agora, fusoDaLoja(est.currency));
  const hoje = est.hours[dia];
  const ontem = est.hours[(dia + 6) % 7];

  // aberta por uma faixa de hoje, ou por uma faixa de ontem que atravessa a meia-noite
  for (const f of hoje.open ? hoje.slots : []) {
    const { ini, fim } = limites(f);
    if (minutos >= ini && minutos < fim) {
      if (ehVinteQuatroHoras(f)) return { definido: true, aberta: true, texto: "Aberto 24 horas" };
      return { definido: true, aberta: true, texto: `Aberto até ${deMinutos(fim)}` };
    }
  }
  for (const f of ontem.open ? ontem.slots : []) {
    const { ini, fim } = limites(f);
    if (fim > 1440 && minutos < fim - 1440 && ini < 1440) return { definido: true, aberta: true, texto: `Aberto até ${deMinutos(fim)}` };
  }

  // fechada: quando abre a seguir?
  for (let k = 0; k <= 7; k++) {
    const d = est.hours[(dia + k) % 7];
    if (!d.open) continue;
    const inicios = d.slots.map((f) => emMinutos(f.start)).filter((i) => k > 0 || i > minutos).sort((a, b) => a - b);
    if (!inicios.length) continue;
    const quando = k === 0 ? "" : k === 1 ? " amanhã" : ` ${NOMES_DIA[(dia + k) % 7].toLowerCase()}`;
    return { definido: true, aberta: false, texto: `Fechado · abre${quando} às ${deMinutos(inicios[0])}` };
  }
  return { definido: true, aberta: false, texto: "Fechado" };
}

/** "12:00–15:00 · 19:00–23:00", ou "Fechado". */
export const resumoDia = (d: DiaHorario) => (d.open && d.slots.length ? d.slots.map((f) => `${f.start}–${f.end}`).join(" · ") : "Fechado");

/** Confere os 7 dias. Devolve o texto do primeiro erro, ou null se estiver tudo certo. */
export function validaHorarios(hours: DiaHorario[]): string | null {
  if (!Array.isArray(hours) || hours.length !== 7) return "O horário tem de ter os 7 dias da semana.";
  for (const i of ORDEM_SEMANA) {
    const d = hours[i];
    if (!d.open) continue;
    const nome = NOMES_DIA[i];
    if (!d.slots.length) return `${nome}: marque como fechado ou ponha um horário.`;
    if (d.slots.length > 2) return `${nome}: no máximo 2 faixas (uma delas pode ser depois do almoço).`;
    for (const f of d.slots) {
      if (!horaValida(f.start) || !horaValida(f.end)) return `${nome}: use horas no formato 11:00.`;
      if (f.start === f.end) return `${nome}: a hora de abrir e a de fechar não podem ser iguais.`;
    }
    if (d.slots.length === 2) {
      const [a, b] = [...d.slots].sort((x, y) => emMinutos(x.start) - emMinutos(y.start));
      if (limites(a).fim > emMinutos(b.start)) return `${nome}: as duas faixas não podem se sobrepor.`;
    }
  }
  return null;
}
