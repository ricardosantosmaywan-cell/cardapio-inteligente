"use client";
/**
 * Administração em MODO LOCAL (sem Supabase): as lojas ficam registadas no localStorage
 * deste navegador. Serve para ver e experimentar a tela /admin; não é partilhado entre aparelhos.
 */
import { DEMO_ZE_PRODUCTS, DEMO_ZE_SLUG, makeStoreSeed } from "./seed";
import { isPlanoId, PLANOS, type Modulo, type PlanoId } from "./planos";
import { completaDia, proximoVencimento, validaAssinatura, type Ciclo, type DadosAssinatura, type EntradaAssinatura } from "./assinatura";

export type LojaLocal = {
  slug: string; nome: string; moeda: "BRL" | "EUR"; ativo: boolean; criado_em: string; limite_mesas: number;
  plano: PlanoId; modulos: Modulo[]; limite_garcons: number;
  assinatura_inicio: string | null; assinatura_dia: number | null; assinatura_vence: string | null;
  assinatura_valor: number | null; assinatura_ciclo: Ciclo;
  contacto_nome: string | null; contacto_telefone: string | null;
};

export type NotaLoja = { id: string; texto: string; autor: string | null; criado_em: string };
export type EventoLoja = { id: string; evento: string; detalhe: Record<string, unknown>; autor: string | null; criado_em: string };

const REG = "cardapio-lojas-local";
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const AUTOR = "modo local";

/** Lojas guardadas antes dos planos ou da assinatura ficam com valores por omissão, como no servidor. */
function normaliza(l: Partial<LojaLocal> & { slug: string }): LojaLocal {
  const plano = isPlanoId(l.plano) ? l.plano : "mesa";
  return {
    nome: l.slug, moeda: "BRL", ativo: true, criado_em: "", ...l,
    limite_mesas: l.limite_mesas ?? 5,
    plano,
    modulos: l.modulos ?? PLANOS[plano].modulos,
    limite_garcons: l.limite_garcons ?? PLANOS[plano].limiteGarcons,
    assinatura_inicio: l.assinatura_inicio ?? null,
    assinatura_dia: l.assinatura_dia ?? null,
    assinatura_vence: l.assinatura_vence ?? null,
    assinatura_valor: l.assinatura_valor ?? null,
    assinatura_ciclo: l.assinatura_ciclo ?? "mensal",
    contacto_nome: l.contacto_nome ?? null,
    contacto_telefone: l.contacto_telefone ?? null,
  };
}

function read(): LojaLocal[] {
  try {
    return (JSON.parse(localStorage.getItem(REG) || "[]") as LojaLocal[]).map(normaliza);
  } catch {
    return [];
  }
}
const write = (l: LojaLocal[]) => localStorage.setItem(REG, JSON.stringify(l));
const atualiza = (slug: string, f: (l: LojaLocal) => LojaLocal) => write(read().map((l) => (l.slug === slug ? f(l) : l)));

/** A loja "demo" aparece sempre primeiro (dados de exemplo) e tem todos os módulos. */
export const listLocal = (): LojaLocal[] => [
  normaliza({ slug: "demo", nome: "Boteco do Largo (demo)", limite_mesas: 8, plano: "completo", limite_garcons: 4 }),
  ...read(),
];

/** Limite de mesas da loja (modo local). */
export const limiteLocal = (slug: string): number => listLocal().find((l) => l.slug === slug)?.limite_mesas ?? 5;

/** Plano, módulos e limite de garçons da loja (modo local). Loja desconhecida: Plano 3, como antes dos planos. */
export const configLocal = (slug: string) => {
  const l = listLocal().find((x) => x.slug === slug);
  return { plano: l?.plano ?? "mesa", modulos: l?.modulos ?? PLANOS.mesa.modulos, limiteGarcons: l?.limite_garcons ?? PLANOS.mesa.limiteGarcons };
};

/* ---------------------------------------------------------------- ficha: notas e histórico (modo local) */

type Ficha = { notas: NotaLoja[]; historico: EventoLoja[] };
const fichaKey = (slug: string) => `cardapio-ficha-local-${slug}`;
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

function lerFicha(slug: string): Ficha {
  try {
    const f = JSON.parse(localStorage.getItem(fichaKey(slug)) || "null");
    return { notas: f?.notas ?? [], historico: f?.historico ?? [] };
  } catch {
    return { notas: [], historico: [] };
  }
}
const gravarFicha = (slug: string, f: Ficha) => localStorage.setItem(fichaKey(slug), JSON.stringify(f));

function registarLocal(slug: string, evento: string, detalhe: Record<string, unknown>) {
  const f = lerFicha(slug);
  f.historico.unshift({ id: uid(), evento, detalhe, autor: AUTOR, criado_em: new Date().toISOString() });
  gravarFicha(slug, f);
}

export const fichaLocal = (slug: string): Ficha => {
  const f = lerFicha(slug);
  return { notas: f.notas.slice(0, 50), historico: f.historico.slice(0, 50) };
};

export function adicionarNotaLocal(slug: string, texto: string): NotaLoja {
  const t = texto.trim();
  if (!t) throw new Error("Escreva a nota.");
  if (t.length > 2000) throw new Error("A nota é muito longa (máximo 2000 caracteres).");
  const f = lerFicha(slug);
  const nota: NotaLoja = { id: uid(), texto: t, autor: AUTOR, criado_em: new Date().toISOString() };
  f.notas.unshift(nota);
  gravarFicha(slug, f);
  return nota;
}

/* ---------------------------------------------------------------- alterações (modo local) */

export function setPlanoLocal(slug: string, i: { plano?: PlanoId; limiteMesas?: number; limiteGarcons?: number }) {
  const antes = read().find((l) => l.slug === slug);
  const mudou: Record<string, { de: unknown; para: unknown }> = {};
  if (antes && i.plano && i.plano !== antes.plano) mudou.plano = { de: antes.plano, para: i.plano };
  if (antes && i.limiteMesas !== undefined && i.limiteMesas !== antes.limite_mesas) mudou.limite_mesas = { de: antes.limite_mesas, para: i.limiteMesas };
  if (antes && i.limiteGarcons !== undefined && i.limiteGarcons !== antes.limite_garcons) mudou.limite_garcons = { de: antes.limite_garcons, para: i.limiteGarcons };
  atualiza(slug, (l) => ({
    ...l,
    ...(i.plano ? { plano: i.plano, modulos: PLANOS[i.plano].modulos } : {}),
    ...(i.limiteMesas !== undefined ? { limite_mesas: i.limiteMesas } : {}),
    ...(i.limiteGarcons !== undefined ? { limite_garcons: i.limiteGarcons } : {}),
  }));
  if (Object.keys(mudou).length) registarLocal(slug, "plano_ou_limites", mudou);
}

/** Moeda da loja (modo local). Os preços guardados ficam com os mesmos números. */
export function setMoedaLocal(slug: string, moeda: "BRL" | "EUR") {
  const antes = read().find((l) => l.slug === slug);
  if (!antes || antes.moeda === moeda) return;
  const chave = `cardapio-db-${slug}`;
  const db = JSON.parse(localStorage.getItem(chave) || "null");
  if (db?.establishment) {
    db.establishment.currency = moeda;
    localStorage.setItem(chave, JSON.stringify(db));
  }
  atualiza(slug, (l) => ({ ...l, moeda }));
  registarLocal(slug, "moeda", { moeda: { de: antes.moeda, para: moeda } });
}

/** Datas, valor e ciclo da assinatura. Devolve os campos gravados. */
export function setAssinaturaLocal(slug: string, entrada: EntradaAssinatura): DadosAssinatura {
  const v = validaAssinatura(entrada);
  if (!v.ok) throw new Error(v.erro);
  const antes = read().find((l) => l.slug === slug);
  if (!antes) return {};
  const dados = completaDia(v.dados, antes);
  const mudou: Record<string, { de: unknown; para: unknown }> = {};
  for (const [k, para] of Object.entries(dados)) {
    const de = (antes as unknown as Record<string, unknown>)[k];
    if (de !== para) mudou[k.replace("assinatura_", "")] = { de, para };
  }
  atualiza(slug, (l) => ({ ...l, ...dados }));
  if (Object.keys(mudou).length) registarLocal(slug, "assinatura", mudou);
  return dados;
}

/** Pagamento recebido: o próximo vencimento avança um ciclo. */
export function registarPagamentoLocal(slug: string): string {
  const l = read().find((x) => x.slug === slug);
  if (!l?.assinatura_vence) throw new Error("Defina primeiro o próximo vencimento desta loja.");
  const novo = proximoVencimento(l.assinatura_vence, l.assinatura_ciclo, l.assinatura_dia);
  atualiza(slug, (x) => ({ ...x, assinatura_vence: novo }));
  registarLocal(slug, "pagamento", { vence_de: l.assinatura_vence, vence_para: novo, valor: l.assinatura_valor, ciclo: l.assinatura_ciclo });
  return novo;
}

export function setContactoLocal(slug: string, c: { nome?: string | null; telefone?: string | null }) {
  const nome = c.nome === undefined ? undefined : (c.nome ?? "").trim() || null;
  const tel = c.telefone === undefined ? undefined : (c.telefone ?? "").trim() || null;
  if ((nome ?? "").length > 120) throw new Error("Nome do contacto muito longo (máximo 120).");
  if ((tel ?? "").length > 40) throw new Error("Telefone muito longo (máximo 40).");
  atualiza(slug, (l) => ({ ...l, ...(nome !== undefined ? { contacto_nome: nome } : {}), ...(tel !== undefined ? { contacto_telefone: tel } : {}) }));
  registarLocal(slug, "contacto", { atualizado: [nome !== undefined && "nome", tel !== undefined && "telefone"].filter(Boolean) });
}

/** Mesas em uso (modo local): lê o estado guardado da loja. */
export function usadasLocal(slug: string): number {
  try {
    const db = JSON.parse(localStorage.getItem(`cardapio-db-${slug}`) || "null");
    return Array.isArray(db?.tables) ? db.tables.length : slug === "demo" ? 5 : 0;
  } catch {
    return 0;
  }
}

export const isSuspendedLocal = (slug: string) => read().some((l) => l.slug === slug && !l.ativo);

export function createLocal(i: { nome: string; slug: string; moeda: "BRL" | "EUR"; mesas: number; plano?: PlanoId; assinatura?: EntradaAssinatura }) {
  const nome = i.nome.trim();
  const plano = isPlanoId(i.plano) ? i.plano : "mesa";
  const comMesa = PLANOS[plano].modulos.includes("mesa");
  const mesas = comMesa ? i.mesas : 0;
  if (nome.length < 2 || nome.length > 80) throw new Error("Informe o nome da loja (2 a 80 letras).");
  if (!SLUG_RE.test(i.slug) || i.slug.length < 3 || i.slug.length > 40) throw new Error("Endereço inválido: use 3 a 40 letras minúsculas, números e hífen.");
  if (comMesa && (!Number.isFinite(mesas) || mesas < 1 || mesas > 60)) throw new Error("Número de mesas entre 1 e 60.");
  if (i.slug === "demo" || read().some((l) => l.slug === i.slug)) throw new Error("Já existe uma loja com esse endereço.");
  const ass = validaAssinatura(i.assinatura ?? {});
  if (!ass.ok) throw new Error(ass.erro);
  const assDados = completaDia(ass.dados, { assinatura_inicio: null, assinatura_dia: null });

  const tokens = Array.from({ length: mesas }, () =>
    Array.from(crypto.getRandomValues(new Uint8Array(18))).map((b) => b.toString(16).padStart(2, "0")).join(""),
  );
  const seed = makeStoreSeed({
    name: nome,
    currency: i.moeda,
    tableNames: Array.from({ length: mesas }, (_, n) => `Mesa ${n + 1}`),
    tokens,
  });
  // Demonstração "Hamburgueria do Zé": cardápio fictício com fotos (ver seed.ts).
  if (i.slug === DEMO_ZE_SLUG) seed.products = DEMO_ZE_PRODUCTS;
  localStorage.setItem(`cardapio-db-${i.slug}`, JSON.stringify(seed));
  write([
    normaliza({ slug: i.slug, nome, moeda: i.moeda, ativo: true, criado_em: new Date().toISOString(), limite_mesas: comMesa ? mesas : 1, plano, ...assDados }),
    ...read(),
  ]);
  registarLocal(i.slug, "criada", { plano, mesas });
}

export function setAtivoLocal(slug: string, ativo: boolean) {
  const antes = read().find((l) => l.slug === slug);
  atualiza(slug, (l) => ({ ...l, ativo }));
  if (antes && antes.ativo !== ativo) registarLocal(slug, ativo ? "reativada" : "suspensa", {});
}
