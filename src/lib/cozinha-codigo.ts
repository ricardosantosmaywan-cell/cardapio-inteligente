"use client";
/**
 * Cozinha com código curto por pessoa.
 * O dono cria as pessoas (nome e 4 números) e autoriza o aparelho da cozinha. Nesse aparelho não há e-mail nem senha:
 * cada pessoa escreve o código, e fica registado quem está de turno e quem marcou cada "Pronto".
 * Com Supabase as regras estão em supabase/migracao-cozinha-codigo.sql. Sem Supabase (demo local) as mesmas
 * regras são imitadas no localStorage, só para experimentar.
 */
import { getSupabase, REMOTE } from "./supabase";
import { msgErro } from "./cozinha";
import type { KitchenStatus } from "./types";

export const CODIGO_RE = /^[0-9]{4}$/;
export const MAX_ERROS = 5;
export const ESPERA_SEG = 300;
const TURNO_MAX = 16 * 3600 * 1000;
const MAX_PESSOAS = 30;
const MAX_APARELHOS = 5;

export type PessoaCozinha = { id: string; nome: string; ativo: boolean };
export type AparelhoCozinha = { id: string; nome: string; criadoEm: number; usadoEm?: number | null; pessoa?: string | null };
export type TurnoCozinha = { id: string; nome: string; aparelho: string; inicio: number; fim?: number | null; prontos: number };
export type GestaoCozinha = { pessoas: PessoaCozinha[]; aparelhos: AparelhoCozinha[]; turnos: TurnoCozinha[] };

export type EstadoAparelho =
  | { ok: true; pessoa: { nome: string; desde: number } | null; espera: number }
  | { ok: false; erro: string };

export type Entrada = { ok: true; nome: string } | { ok: false; erro: string; restam?: number; espera?: number };

const ERROS: Record<string, string> = {
  nome_invalido: "Escreva o nome (até 40 letras).",
  codigo_invalido: "O código tem de ter 4 números.",
  codigo_repetido: "Esse código já é de outra pessoa desta loja. Escolha outro.",
  pessoa_nao_encontrada: "Essa pessoa já não existe.",
  limite_pessoas: `Chegou ao limite de ${MAX_PESSOAS} pessoas. Apague quem já não trabalha aqui.`,
  limite_aparelhos: `Chegou ao limite de ${MAX_APARELHOS} aparelhos. Retire um que já não se use.`,
  aparelho_invalido: "Este aparelho já não está autorizado.",
  sem_turno: "Ninguém está de turno neste aparelho.",
};
export const textoErro = (e: string) => ERROS[e] ?? msgErro(e);

export function textoEntrada(r: Extract<Entrada, { ok: false }>) {
  if (r.erro === "bloqueado") return `Muitos códigos errados. Espere ${Math.max(1, Math.ceil((r.espera ?? ESPERA_SEG) / 60))} min.`;
  if (r.erro === "codigo_errado") return `Código errado. ${r.restam === 1 ? "Falta 1 tentativa" : `Faltam ${r.restam} tentativas`} antes de esperar.`;
  return textoErro(r.erro);
}

/* ---------------------------------------------------------------- chave deste aparelho */

const chaveKey = (slug: string) => `cozinha-aparelho-${slug}`;
export const lerChave = (slug: string): string | null => {
  try {
    return localStorage.getItem(chaveKey(slug));
  } catch {
    return null;
  }
};
export const gravarChave = (slug: string, chave: string | null) => {
  if (chave) localStorage.setItem(chaveKey(slug), chave);
  else localStorage.removeItem(chaveKey(slug));
};

/* ---------------------------------------------------------------- modo local */

type Local = {
  pessoas: (PessoaCozinha & { codigo: string })[];
  aparelhos: (AparelhoCozinha & { chave: string; falhas: number; bloqueadoAte: number })[];
  turnos: { id: string; pessoaId: string; nome: string; aparelhoId: string; inicio: number; fim?: number }[];
  /** pedido → turno que o marcou pronto */
  prontos: Record<string, string>;
};

const localKey = (slug: string) => `cozinha-local-${slug}`;
const novoId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

function lerLocal(slug: string): Local {
  let l: Local = { pessoas: [], aparelhos: [], turnos: [], prontos: {} };
  try {
    l = { ...l, ...JSON.parse(localStorage.getItem(localKey(slug)) || "{}") };
  } catch {
    /* dados estragados: começa de novo */
  }
  const agora = Date.now();
  for (const t of l.turnos) if (!t.fim && agora - t.inicio > TURNO_MAX) t.fim = t.inicio + TURNO_MAX;
  return l;
}

function comLocal<T>(slug: string, f: (l: Local) => T): T {
  const l = lerLocal(slug);
  const r = f(l);
  localStorage.setItem(localKey(slug), JSON.stringify(l));
  return r;
}

const terminar = (l: Local, quais: (t: Local["turnos"][number]) => boolean) => {
  for (const t of l.turnos) if (!t.fim && quais(t)) t.fim = Date.now();
};

export function contarProntoLocal(slug: string, chave: string, pedidoId: string, estado: KitchenStatus) {
  comLocal(slug, (l) => {
    delete l.prontos[pedidoId];
    const a = l.aparelhos.find((x) => x.chave === chave);
    const t = a && l.turnos.find((x) => x.aparelhoId === a.id && !x.fim);
    if (t && estado === "pronto") l.prontos[pedidoId] = t.id;
  });
}

/* ---------------------------------------------------------------- servidor */

async function rpc<T extends { ok: boolean; erro?: string }>(fn: string, args: Record<string, unknown>): Promise<T> {
  const sb = getSupabase();
  if (!sb) return { ok: false, erro: "Sem ligação ao servidor." } as T;
  const { data, error } = await sb.rpc(fn, args);
  return error ? ({ ok: false, erro: error.message } as T) : (data as T);
}

/** Chamada de gestão: em caso de recusa, lança a mensagem pronta a mostrar. */
async function exigir<T extends { ok: boolean; erro?: string }>(fn: string, args: Record<string, unknown>): Promise<T> {
  const r = await rpc<T>(fn, args);
  if (!r.ok) throw new Error(textoErro(r.erro ?? "erro"));
  return r;
}
const recusar = (erro: string): never => {
  throw new Error(textoErro(erro));
};

/* ---------------------------------------------------------------- no aparelho da cozinha */

export const aparelho = {
  async estado(slug: string, chave: string): Promise<EstadoAparelho> {
    if (REMOTE) return rpc<EstadoAparelho>("cozinha_turno", { p_slug: slug, p_chave: chave });
    return comLocal(slug, (l): EstadoAparelho => {
      const a = l.aparelhos.find((x) => x.chave === chave);
      if (!a) return { ok: false, erro: "aparelho_invalido" };
      const t = l.turnos.find((x) => x.aparelhoId === a.id && !x.fim);
      return { ok: true, pessoa: t ? { nome: t.nome, desde: t.inicio } : null, espera: Math.max(0, Math.ceil((a.bloqueadoAte - Date.now()) / 1000)) };
    });
  },

  async entrar(slug: string, chave: string, codigo: string): Promise<Entrada> {
    if (REMOTE) return rpc<Entrada>("cozinha_entrar", { p_slug: slug, p_chave: chave, p_codigo: codigo });
    return comLocal(slug, (l): Entrada => {
      const a = l.aparelhos.find((x) => x.chave === chave);
      if (!a) return { ok: false, erro: "aparelho_invalido" };
      const agora = Date.now();
      if (a.bloqueadoAte > agora) return { ok: false, erro: "bloqueado", espera: Math.ceil((a.bloqueadoAte - agora) / 1000) };
      const p = l.pessoas.find((x) => x.ativo && x.codigo === codigo);
      if (!p) {
        a.falhas += 1;
        if (a.falhas >= MAX_ERROS) {
          a.falhas = 0;
          a.bloqueadoAte = agora + ESPERA_SEG * 1000;
          return { ok: false, erro: "bloqueado", espera: ESPERA_SEG };
        }
        return { ok: false, erro: "codigo_errado", restam: MAX_ERROS - a.falhas };
      }
      a.falhas = 0;
      a.bloqueadoAte = 0;
      a.usadoEm = agora;
      terminar(l, (t) => t.aparelhoId === a.id);
      l.turnos.push({ id: novoId(), pessoaId: p.id, nome: p.nome, aparelhoId: a.id, inicio: agora });
      return { ok: true, nome: p.nome };
    });
  },

  async sair(slug: string, chave: string): Promise<void> {
    if (REMOTE) return void (await rpc("cozinha_sair", { p_slug: slug, p_chave: chave }));
    comLocal(slug, (l) => {
      const a = l.aparelhos.find((x) => x.chave === chave);
      if (a) terminar(l, (t) => t.aparelhoId === a.id);
    });
  },
};

/* ---------------------------------------------------------------- gestão pelo dono */

export const gestao = {
  async ler(slug: string): Promise<GestaoCozinha> {
    if (REMOTE) return exigir<{ ok: boolean; erro?: string } & GestaoCozinha>("cozinha_gestao", { p_slug: slug });
    return comLocal(slug, (l) => ({
      pessoas: l.pessoas.map(({ id, nome, ativo }) => ({ id, nome, ativo })).sort((a, b) => a.nome.localeCompare(b.nome)),
      aparelhos: l.aparelhos.map((a) => ({
        id: a.id, nome: a.nome, criadoEm: a.criadoEm, usadoEm: a.usadoEm,
        pessoa: l.turnos.find((t) => t.aparelhoId === a.id && !t.fim)?.nome,
      })),
      turnos: [...l.turnos]
        .sort((a, b) => b.inicio - a.inicio)
        .slice(0, 50)
        .map((t) => ({
          id: t.id, nome: t.nome, inicio: t.inicio, fim: t.fim,
          aparelho: l.aparelhos.find((a) => a.id === t.aparelhoId)?.nome ?? "Aparelho retirado",
          prontos: Object.values(l.prontos).filter((x) => x === t.id).length,
        })),
    }));
  },

  /** Sem `id` cria. Ao alterar, `codigo` vazio mantém o atual. */
  async gravarPessoa(slug: string, p: { id?: string; nome: string; codigo?: string; ativo: boolean }): Promise<void> {
    if (REMOTE) {
      await exigir("cozinha_pessoa_gravar", { p_slug: slug, p_id: p.id ?? null, p_nome: p.nome, p_codigo: p.codigo || null, p_ativo: p.ativo });
      return;
    }
    comLocal(slug, (l) => {
      const nome = p.nome.trim();
      if (!nome || nome.length > 40) recusar("nome_invalido");
      if ((!p.id || p.codigo) && !CODIGO_RE.test(p.codigo ?? "")) recusar("codigo_invalido");
      if (p.codigo && l.pessoas.some((x) => x.id !== p.id && x.codigo === p.codigo)) recusar("codigo_repetido");
      if (!p.id) {
        if (l.pessoas.length >= MAX_PESSOAS) recusar("limite_pessoas");
        l.pessoas.push({ id: novoId(), nome, codigo: p.codigo!, ativo: p.ativo });
        return;
      }
      const x = l.pessoas.find((y) => y.id === p.id) ?? recusar("pessoa_nao_encontrada");
      x.nome = nome;
      x.ativo = p.ativo;
      if (p.codigo) x.codigo = p.codigo;
      if (!p.ativo || p.codigo) terminar(l, (t) => t.pessoaId === p.id);
    });
  },

  async apagarPessoa(slug: string, id: string): Promise<void> {
    if (REMOTE) return void (await exigir("cozinha_pessoa_apagar", { p_slug: slug, p_id: id }));
    comLocal(slug, (l) => {
      terminar(l, (t) => t.pessoaId === id);
      l.pessoas = l.pessoas.filter((x) => x.id !== id);
    });
  },

  /** Devolve a chave que o aparelho tem de guardar. */
  async autorizar(slug: string, nome: string): Promise<string> {
    if (REMOTE) return (await exigir<{ ok: boolean; erro?: string; chave: string }>("cozinha_aparelho_autorizar", { p_slug: slug, p_nome: nome })).chave;
    return comLocal(slug, (l) => {
      if (l.aparelhos.length >= MAX_APARELHOS) recusar("limite_aparelhos");
      const chave = novoId() + novoId();
      l.aparelhos.push({ id: novoId(), nome: nome.trim() || "Aparelho da cozinha", criadoEm: Date.now(), chave, falhas: 0, bloqueadoAte: 0 });
      return chave;
    });
  },

  async revogar(slug: string, id: string): Promise<void> {
    if (REMOTE) return void (await exigir("cozinha_aparelho_revogar", { p_slug: slug, p_id: id }));
    comLocal(slug, (l) => {
      terminar(l, (t) => t.aparelhoId === id);
      l.aparelhos = l.aparelhos.filter((x) => x.id !== id);
    });
  },
};
