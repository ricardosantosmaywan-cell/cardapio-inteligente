/**
 * Planos e módulos. É a única definição: o servidor (rotas /api) e o ecrã importam daqui.
 * O que cada loja pode usar vem da coluna `lojas.modulos`, nunca do plano em si:
 * assim um plano novo ou um combo é só uma linha nova aqui.
 */
export type Modulo = "whatsapp" | "delivery" | "mesa";
export type PlanoId = "whatsapp" | "delivery" | "mesa" | "completo";

export const MODULOS: Modulo[] = ["whatsapp", "delivery", "mesa"];

export type Plano = {
  id: PlanoId;
  /** nome comercial curto */
  nome: string;
  modulos: Modulo[];
  /** limites da faixa de entrada; o administrador pode alterá-los por loja */
  limiteMesas: number;
  limiteGarcons: number;
};

export const PLANOS: Record<PlanoId, Plano> = {
  whatsapp: { id: "whatsapp", nome: "Plano 1 · Delivery para WhatsApp", modulos: ["whatsapp"], limiteMesas: 1, limiteGarcons: 0 },
  delivery: { id: "delivery", nome: "Plano 2 · Delivery completo", modulos: ["whatsapp", "delivery"], limiteMesas: 1, limiteGarcons: 0 },
  mesa: { id: "mesa", nome: "Plano 3 · Mesa", modulos: ["mesa"], limiteMesas: 5, limiteGarcons: 2 },
  completo: { id: "completo", nome: "Completo · Delivery + Mesa", modulos: ["whatsapp", "delivery", "mesa"], limiteMesas: 5, limiteGarcons: 2 },
};

export const PLANO_IDS = Object.keys(PLANOS) as PlanoId[];

export const isPlanoId = (v: unknown): v is PlanoId => typeof v === "string" && v in PLANOS;

export const temModuloEm = (modulos: readonly string[] | null | undefined, m: Modulo) => !!modulos?.includes(m);

/** Nome do plano mais simples que inclui o módulo, para a mensagem "disponível no plano X". */
export const planoQueInclui = (m: Modulo): string => (Object.values(PLANOS).find((p) => p.modulos.includes(m) && p.id !== "completo") ?? PLANOS.completo).nome;

/**
 * Mensalidade sugerida por moeda, em cêntimos (decidida em 2026-12-04). Só preenche o formulário, que se pode alterar.
 * O combo "completo" não tem preço.
 */
export const PRECO_SUGERIDO: Record<"EUR" | "BRL", Partial<Record<PlanoId, number>>> = {
  EUR: { whatsapp: 2990, delivery: 3990, mesa: 4990 },
  BRL: { whatsapp: 9700, delivery: 14900, mesa: 19900 },
};
