"use client";
/**
 * Administração em MODO LOCAL (sem Supabase): as lojas ficam registadas no localStorage
 * deste navegador. Serve para ver e experimentar a tela /admin; não é partilhado entre aparelhos.
 */
import { makeStoreSeed } from "./seed";
import { isPlanoId, PLANOS, type Modulo, type PlanoId } from "./planos";

export type LojaLocal = {
  slug: string; nome: string; moeda: "BRL" | "EUR"; ativo: boolean; criado_em: string; limite_mesas: number;
  plano: PlanoId; modulos: Modulo[]; limite_garcons: number;
};

const REG = "cardapio-lojas-local";
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Lojas guardadas antes dos planos não têm plano: ficam com o Plano 3 (Mesa), como no servidor. */
function normaliza(l: Partial<LojaLocal> & { slug: string }): LojaLocal {
  const plano = isPlanoId(l.plano) ? l.plano : "mesa";
  return {
    nome: l.slug, moeda: "BRL", ativo: true, criado_em: "", ...l,
    limite_mesas: l.limite_mesas ?? 5,
    plano,
    modulos: l.modulos ?? PLANOS[plano].modulos,
    limite_garcons: l.limite_garcons ?? PLANOS[plano].limiteGarcons,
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

export const setPlanoLocal = (slug: string, i: { plano?: PlanoId; limiteMesas?: number; limiteGarcons?: number }) =>
  write(
    read().map((l) =>
      l.slug !== slug ? l : {
        ...l,
        ...(i.plano ? { plano: i.plano, modulos: PLANOS[i.plano].modulos } : {}),
        ...(i.limiteMesas !== undefined ? { limite_mesas: i.limiteMesas } : {}),
        ...(i.limiteGarcons !== undefined ? { limite_garcons: i.limiteGarcons } : {}),
      },
    ),
  );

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

export function createLocal(i: { nome: string; slug: string; moeda: "BRL" | "EUR"; mesas: number; plano?: PlanoId }) {
  const nome = i.nome.trim();
  const plano = isPlanoId(i.plano) ? i.plano : "mesa";
  const comMesa = PLANOS[plano].modulos.includes("mesa");
  const mesas = comMesa ? i.mesas : 0;
  if (nome.length < 2 || nome.length > 80) throw new Error("Informe o nome da loja (2 a 80 letras).");
  if (!SLUG_RE.test(i.slug) || i.slug.length < 3 || i.slug.length > 40) throw new Error("Endereço inválido: use 3 a 40 letras minúsculas, números e hífen.");
  if (comMesa && (!Number.isFinite(mesas) || mesas < 1 || mesas > 60)) throw new Error("Número de mesas entre 1 e 60.");
  if (i.slug === "demo" || read().some((l) => l.slug === i.slug)) throw new Error("Já existe uma loja com esse endereço.");

  const tokens = Array.from({ length: mesas }, () =>
    Array.from(crypto.getRandomValues(new Uint8Array(18))).map((b) => b.toString(16).padStart(2, "0")).join(""),
  );
  const seed = makeStoreSeed({
    name: nome,
    currency: i.moeda,
    tableNames: Array.from({ length: mesas }, (_, n) => `Mesa ${n + 1}`),
    tokens,
  });
  localStorage.setItem(`cardapio-db-${i.slug}`, JSON.stringify(seed));
  write([
    normaliza({ slug: i.slug, nome, moeda: i.moeda, ativo: true, criado_em: new Date().toISOString(), limite_mesas: comMesa ? mesas : 1, plano }),
    ...read(),
  ]);
}

export const setAtivoLocal = (slug: string, ativo: boolean) =>
  write(read().map((l) => (l.slug === slug ? { ...l, ativo } : l)));
