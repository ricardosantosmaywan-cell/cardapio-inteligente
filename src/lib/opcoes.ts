/**
 * Opções e extras de um produto, alergénios e o preço de uma linha de pedido. Funções puras.
 *
 * `precoLinha` é a regra do preço com opções: soma o preço do produto e o das opções escolhidas, e recusa
 * escolhas fora do mínimo e do máximo de cada grupo. O servidor aplica a mesma regra (passo 1.5), porque
 * o preço nunca pode vir do ecrã do cliente.
 */
import type { GrupoOpcoes, ItemOpcao, Product } from "./types";

/* ---------------------------------------------------------------- alergénios (os 14 de declaração obrigatória na UE) */

export const ALERGENOS: { id: string; nome: string }[] = [
  { id: "gluten", nome: "Glúten" },
  { id: "crustaceos", nome: "Crustáceos" },
  { id: "ovos", nome: "Ovos" },
  { id: "peixe", nome: "Peixe" },
  { id: "amendoim", nome: "Amendoins" },
  { id: "soja", nome: "Soja" },
  { id: "leite", nome: "Leite" },
  { id: "frutos_casca_rija", nome: "Frutos de casca rija" },
  { id: "aipo", nome: "Aipo" },
  { id: "mostarda", nome: "Mostarda" },
  { id: "sesamo", nome: "Sésamo" },
  { id: "sulfitos", nome: "Dióxido de enxofre e sulfitos" },
  { id: "tremoco", nome: "Tremoço" },
  { id: "moluscos", nome: "Moluscos" },
];

const NOME_ALERGENO = new Map(ALERGENOS.map((a) => [a.id, a.nome]));

/** Nomes dos alergénios, na ordem oficial; ignora códigos desconhecidos. */
export const nomesAlergenos = (ids: readonly string[] | undefined) => ALERGENOS.filter((a) => ids?.includes(a.id)).map((a) => a.nome);

/** Linha para mostrar ao cliente: "Alergénios: Glúten, Leite". Vazio se não houver nada declarado. */
export function textoAlergenos(p: Pick<Product, "allergens" | "allergenNote">): string {
  const nomes = nomesAlergenos(p.allergens);
  const nota = (p.allergenNote ?? "").trim();
  if (nomes.length) return `Alergénios: ${nomes.join(", ")}${nota ? `. ${nota}` : ""}`;
  return nota ? `Alerta: ${nota}` : "";
}

export const alergenoValido = (id: string) => NOME_ALERGENO.has(id);

/* ---------------------------------------------------------------- grupos de opções */

export const MAX_GRUPOS = 20;
export const MAX_OPCOES = 40;
export const MAX_PRECO_OPCAO = 100_000; // 1000,00 em centavos

/** Máximo de escolhas do grupo: o definido, ou o número de opções se não houver limite. */
export const maximoDoGrupo = (g: Pick<GrupoOpcoes, "max" | "options">) => g.max ?? g.options.length;

export const obrigatorio = (g: Pick<GrupoOpcoes, "min">) => g.min >= 1;

/** "Escolha 1 opção", "Escolha até 3", "Escolha quantas quiser"… */
export function resumoGrupo(g: GrupoOpcoes): string {
  const max = maximoDoGrupo(g);
  if (max <= 1) return "Escolha 1 opção";
  if (g.min === max) return `Escolha ${max}`;
  if (g.min >= 1) return `Escolha de ${g.min} a ${max}`;
  return g.max === undefined || g.max >= g.options.length ? "Escolha quantas quiser" : `Escolha até ${max}`;
}

/** Confere os grupos de um produto. Devolve o texto do primeiro erro, ou null se estiver tudo certo. */
export function validaGrupos(grupos: GrupoOpcoes[] | undefined): string | null {
  if (!grupos?.length) return null;
  if (grupos.length > MAX_GRUPOS) return `No máximo ${MAX_GRUPOS} grupos de opções por produto.`;
  const nomes = new Set<string>();
  const ids = new Set<string>();
  for (const g of grupos) {
    const nome = g.name.trim();
    if (!nome) return "Dê um nome a cada grupo de opções (por exemplo, Extras).";
    if (nome.length > 60) return `${nome}: o nome do grupo é muito longo (máximo 60 letras).`;
    if (nomes.has(nome.toLowerCase())) return `Há dois grupos chamados “${nome}”. Use nomes diferentes.`;
    nomes.add(nome.toLowerCase());
    if (!g.options.length) return `${nome}: ponha pelo menos uma opção.`;
    if (g.options.length > MAX_OPCOES) return `${nome}: no máximo ${MAX_OPCOES} opções por grupo.`;
    for (const o of g.options) {
      if (!o.name.trim()) return `${nome}: dê um nome a cada opção.`;
      if (o.name.trim().length > 60) return `${nome}: o nome de uma opção é muito longo (máximo 60 letras).`;
      if (!Number.isInteger(o.price) || o.price < 0 || o.price > MAX_PRECO_OPCAO) return `${nome} · ${o.name.trim()}: preço inválido.`;
      if (ids.has(o.id)) return `${nome}: há opções repetidas.`;
      ids.add(o.id);
    }
    if (!Number.isInteger(g.min) || g.min < 0) return `${nome}: o mínimo de escolhas deve ser 0 ou mais.`;
    if (g.min > g.options.length) return `${nome}: o mínimo (${g.min}) não pode ser maior que o número de opções (${g.options.length}).`;
    if (g.max !== undefined) {
      if (!Number.isInteger(g.max) || g.max < 1) return `${nome}: o máximo de escolhas deve ser 1 ou mais (ou deixe vazio para sem limite).`;
      if (g.max > g.options.length) return `${nome}: o máximo (${g.max}) não pode ser maior que o número de opções (${g.options.length}).`;
      if (g.max < g.min) return `${nome}: o máximo não pode ser menor que o mínimo.`;
    }
  }
  return null;
}

/** Cópia dos grupos com ids novos, para "copiar grupos de outro produto" sem ligar os dois. */
export function copiaGrupos(grupos: GrupoOpcoes[], novoId: (prefixo: string) => string): GrupoOpcoes[] {
  return grupos.map((g) => ({ ...g, id: novoId("g"), options: g.options.map((o) => ({ ...o, id: novoId("op") })) }));
}

/* ---------------------------------------------------------------- escolhas de uma linha */

/** Tira os grupos sem nada escolhido. Devolve `undefined` se não sobrar nada. */
export function limpaEscolhas(e: Record<string, string[]> | undefined): Record<string, string[]> | undefined {
  const l = Object.fromEntries(Object.entries(e ?? {}).filter(([, ids]) => ids.length > 0));
  return Object.keys(l).length ? l : undefined;
}

/** Chave de uma linha da sacola: o mesmo produto com as mesmas escolhas junta-se; com escolhas diferentes fica à parte. */
export function chaveLinha(productId: string, e?: Record<string, string[]>): string {
  const l = limpaEscolhas(e);
  if (!l) return productId;
  return `${productId}#${JSON.stringify(Object.keys(l).sort().map((k) => [k, [...l[k]].sort()]))}`;
}

/** "Médio · + Bacon": as escolhas de um item do pedido, com "+" nas que custam. */
export const textoOpcoes = (o: readonly ItemOpcao[] | null | undefined) => (o ?? []).map((x) => (x.preco > 0 ? `+ ${x.opcao}` : x.opcao)).join(" · ");

/* ---------------------------------------------------------------- preço de uma linha de pedido */

/** O que o cliente escolheu: para cada grupo (pelo id), os ids das opções. */
export type Escolhas = Record<string, string[]>;

export type LinhaPreco =
  | { ok: true; total: number; extras: number; escolhidas: { grupo: string; opcao: string; preco: number }[] }
  | { ok: false; erro: string };

/**
 * Preço unitário do produto com as opções escolhidas. Recusa:
 * grupo ou opção que não existe, opção repetida, e número de escolhas abaixo do mínimo ou acima do máximo do grupo.
 */
export function precoLinha(produto: Pick<Product, "price" | "optionGroups">, escolhas: Escolhas = {}): LinhaPreco {
  const grupos = produto.optionGroups ?? [];
  for (const id of Object.keys(escolhas)) {
    if (!grupos.some((g) => g.id === id) && escolhas[id].length) return { ok: false, erro: "Opção que não existe neste produto." };
  }
  let extras = 0;
  const escolhidas: { grupo: string; opcao: string; preco: number }[] = [];
  for (const g of grupos) {
    const ids = escolhas[g.id] ?? [];
    if (new Set(ids).size !== ids.length) return { ok: false, erro: `${g.name}: a mesma opção foi escolhida mais de uma vez.` };
    const max = maximoDoGrupo(g);
    if (ids.length < g.min) return { ok: false, erro: g.min === 1 ? `${g.name}: escolha uma opção.` : `${g.name}: escolha pelo menos ${g.min}.` };
    if (ids.length > max) return { ok: false, erro: max === 1 ? `${g.name}: escolha só uma opção.` : `${g.name}: escolha no máximo ${max}.` };
    for (const id of ids) {
      const o = g.options.find((x) => x.id === id);
      if (!o) return { ok: false, erro: `${g.name}: opção que não existe.` };
      extras += o.price;
      escolhidas.push({ grupo: g.name, opcao: o.name, preco: o.price });
    }
  }
  return { ok: true, total: produto.price + extras, extras, escolhidas };
}
