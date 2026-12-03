/**
 * Encomenda do Plano 1: o cliente monta a sacola no cardápio e envia o pedido para o WhatsApp da loja.
 * O pedido não fica no sistema e o pagamento é feito entre o cliente e a loja. Funções puras.
 */
import { nomePagamento } from "./pagamento";
import { precoLinha, textoOpcoes, type Escolhas } from "./opcoes";
import { textoTempo } from "./perfil";
import type { DB, FormaPagamento } from "./types";
import { money, offerLive } from "./utils";

export type LinhaSacola = { productId: string; escolhas?: Escolhas; nota?: string; qty: number };
export type Modo = "entrega" | "levantamento";
export type Dados = {
  nome: string;
  telefone: string;
  modo: Modo;
  morada: string;
  localidade: string;
  pagamento: FormaPagamento | "";
  /** "preciso de troco para…", só com numerário; em centavos */
  troco?: number;
  observacao: string;
};

/** Palavras que mudam entre Portugal (tratamento por "tu", como no modelo de referência) e Brasil. */
export const palavras = (db: DB) =>
  db.establishment.currency === "EUR"
    ? {
        levantamento: "Recolha", recolher: "Recolher no local", morada: "Morada", telefone: "Telemóvel",
        saco: "saco", teuSaco: "O teu saco", receber: "Como queres receber?", nome: "O teu nome",
        telefoneAjuda: "Telemóvel (9 dígitos)", moradaAjuda: "Morada completa (rua, n.º, andar, código postal)",
        observacao: "Alguma observação?", exemploObs: "Ex: pão sem gergelim, molho à parte…", monta: "Monta ao teu gosto",
        poupa: "Poupa", pesquisar: "Pesquisar no menu",
        alergia: "Se tens alguma alergia ou intolerância, avisa-nos antes de pedir.",
        faltaNome: "Indica o teu nome para continuar.", faltaTelefone: "Indica o teu telemóvel (9 dígitos).",
        faltaMorada: "Indica a morada de entrega.", faltaPagamento: "Escolhe como vais pagar.",
        retira: "Retira do saco o que já não está disponível.", vazio: "O teu saco está vazio.",
        aceitas: (loja: string) => `Ao enviar, o teu nome, telemóvel e morada seguem pelo WhatsApp para ${loja}, só para tratar este pedido. O pagamento é feito diretamente à loja.`,
        enviado: "Abrimos o WhatsApp com o teu pedido escrito. O pedido só chega à loja quando carregares em enviar, e a loja confirma por lá.",
        carrega: "Falta carregar em enviar",
      }
    : {
        levantamento: "Retirada", recolher: "Retirar no local", morada: "Endereço", telefone: "Celular",
        saco: "sacola", teuSaco: "Sua sacola", receber: "Como quer receber?", nome: "Seu nome",
        telefoneAjuda: "Celular com DDD", moradaAjuda: "Endereço completo (rua, número, complemento, bairro)",
        observacao: "Alguma observação?", exemploObs: "Ex.: sem cebola, molho à parte…", monta: "Monte do seu jeito",
        poupa: "Economize", pesquisar: "Buscar no cardápio",
        alergia: "Se você tem alguma alergia ou intolerância, avise antes de pedir.",
        faltaNome: "Informe seu nome para continuar.", faltaTelefone: "Informe seu celular com DDD.",
        faltaMorada: "Informe o endereço de entrega.", faltaPagamento: "Escolha como vai pagar.",
        retira: "Retire da sacola o que já não está disponível.", vazio: "Sua sacola está vazia.",
        aceitas: (loja: string) => `Ao enviar, seu nome, celular e endereço seguem pelo WhatsApp para ${loja}, só para tratar este pedido. O pagamento é feito direto à loja.`,
        enviado: "Abrimos o WhatsApp com seu pedido escrito. O pedido só chega à loja quando você tocar em enviar, e a loja confirma por lá.",
        carrega: "Falta tocar em enviar",
      };

export const modosAtivos = (db: DB): Modo[] => [
  ...(db.establishment.delivery?.enabled ? (["entrega"] as const) : []),
  ...(db.establishment.pickup?.enabled ? (["levantamento"] as const) : []),
];

export const chaveSacola = (l: Pick<LinhaSacola, "productId" | "escolhas" | "nota">) =>
  JSON.stringify([l.productId, Object.entries(l.escolhas ?? {}).map(([g, ids]) => [g, [...ids].sort()]).sort(), l.nota?.trim() ?? ""]);

export type LinhaCalculada = LinhaSacola & { chave: string; nome: string; emoji: string; photo?: string; preco: number; opcoes: string; ok: boolean };

/** Preços e disponibilidade vêm sempre do cardápio de agora, nunca do que ficou guardado na sacola. */
export function calculaSacola(db: DB, sacola: LinhaSacola[], agora = new Date()): LinhaCalculada[] {
  return sacola.map((l) => {
    const chave = chaveSacola(l);
    if (l.productId.startsWith("offer:")) {
      const o = db.offers.find((x) => x.id === l.productId.slice(6));
      return { ...l, chave, nome: o?.title ?? "Oferta removida", emoji: o?.emoji ?? "🏷️", photo: o?.photo, preco: o?.price ?? 0, opcoes: "", ok: !!o && offerLive(o, agora) };
    }
    const p = db.products.find((x) => x.id === l.productId);
    if (!p) return { ...l, chave, nome: "Produto removido", emoji: "🍽️", preco: 0, opcoes: "", ok: false };
    const r = precoLinha(p, l.escolhas);
    return { ...l, chave, nome: p.name, emoji: p.emoji, photo: p.photo, preco: r.ok ? r.total : p.price, opcoes: r.ok ? textoOpcoes(r.escolhidas) : "", ok: p.available && r.ok };
  });
}

export function totais(db: DB, linhas: LinhaCalculada[], modo: Modo) {
  const subtotal = linhas.reduce((s, l) => s + l.preco * l.qty, 0);
  const d = db.establishment.delivery;
  const taxa = modo === "entrega" ? (d?.fee ?? 0) : 0;
  const falta = modo === "entrega" ? Math.max(0, (d?.minOrder ?? 0) - subtotal) : 0;
  return { subtotal, taxa, total: subtotal + taxa, falta };
}

/** O que impede o envio, pela ordem em que o cliente o pode resolver. null = pode enviar. */
export function impedimento(db: DB, linhas: LinhaCalculada[], d: Dados, aberta: boolean): string | null {
  const p = palavras(db);
  if (!db.establishment.whatsapp) return "A loja ainda não indicou o número de WhatsApp.";
  if (!modosAtivos(db).includes(d.modo)) return "A loja ainda não está a receber encomendas.";
  if (!aberta) return "A loja está fechada agora.";
  if (!linhas.length) return p.vazio;
  if (linhas.some((l) => !l.ok)) return p.retira;
  const { falta, total } = totais(db, linhas, d.modo);
  if (falta > 0) return `Faltam ${money(falta)} para o pedido mínimo de entrega.`;
  if (!d.nome.trim()) return p.faltaNome;
  if (d.telefone.replace(/\D/g, "").length < 9) return p.faltaTelefone;
  if (d.modo === "entrega" && !d.morada.trim()) return p.faltaMorada;
  if (!d.pagamento) return p.faltaPagamento;
  if (d.pagamento === "numerario" && d.troco !== undefined && d.troco > 0 && d.troco < total) return "O valor para o troco é menor que o total.";
  return null;
}

/** Texto limpo para uma linha da mensagem: sem quebras nem marcas de formatação do WhatsApp. */
const limpo = (s: string) => s.replace(/\s+/g, " ").replace(/[*_~`]/g, "").trim();

export function mensagemPedido(db: DB, linhas: LinhaCalculada[], d: Dados): string {
  const est = db.establishment;
  const p = palavras(db);
  const t = totais(db, linhas, d.modo);
  const tempo = d.modo === "entrega" ? est.delivery : est.pickup;
  const m: string[] = [`*Novo pedido · ${limpo(est.name)}*`, ""];
  for (const l of linhas) {
    m.push(`*${l.qty}× ${limpo(l.nome)}* · ${money(l.preco * l.qty)}`);
    if (l.opcoes) m.push(`   ${limpo(l.opcoes)}`);
    if (l.nota?.trim()) m.push(`   Obs.: ${limpo(l.nota)}`);
  }
  m.push("", `Subtotal: ${money(t.subtotal)}`);
  if (d.modo === "entrega") m.push(`Taxa de entrega: ${t.taxa ? money(t.taxa) : "grátis"}`);
  m.push(`*Total: ${money(t.total)}*`, "");
  m.push(`*${d.modo === "entrega" ? "Entrega" : p.levantamento}*${tempo ? ` (${textoTempo(tempo.minMinutes, tempo.maxMinutes)})` : ""}`);
  if (d.modo === "entrega") {
    m.push(`${p.morada}: ${limpo(d.morada)}`);
    if (d.localidade.trim()) m.push(limpo(d.localidade));
  }
  m.push("", `Nome: ${limpo(d.nome)}`, `${p.telefone}: ${limpo(d.telefone)}`);
  if (d.pagamento) {
    const troco = d.pagamento === "numerario" && d.troco ? ` (troco para ${money(d.troco)})` : "";
    m.push(`Pagamento: ${nomePagamento(est.currency, d.pagamento)}${troco}`);
  }
  if (d.observacao.trim()) m.push("", `Observações: ${limpo(d.observacao)}`);
  return m.join("\n");
}
