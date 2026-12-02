export type Currency = "BRL" | "EUR";

export type Category = { id: string; name: string; order: number };

/** Uma escolha dentro de um grupo (por exemplo "Bacon"). `price` é o que se soma ao preço do produto, em centavos (0 = sem custo). */
export type Opcao = { id: string; name: string; price: number };

/**
 * Grupo de opções de um produto: "Ponto da carne", "Extras", "Retirar"…
 * `min` 1 ou mais = obrigatório. `max` em falta = sem limite (até ao número de opções).
 * Cada opção só se escolhe uma vez.
 */
export type GrupoOpcoes = { id: string; name: string; min: number; max?: number; options: Opcao[] };

export type Product = {
  id: string;
  categoryId: string;
  name: string;
  description: string;
  price: number; // centavos
  emoji: string;
  photo?: string; // endereço da foto no armazenamento (ou data URL no modo local e em fotos antigas)
  available: boolean; // false = esgotado
  /** opções e extras que o cliente escolhe ao pedir */
  optionGroups?: GrupoOpcoes[];
  /** alergénios declarados (os 14 da UE, por código); usado em Portugal */
  allergens?: string[];
  /** alerta livre sobre alergénios (por exemplo "Contém glúten e leite"); usado no Brasil */
  allergenNote?: string;
  /** "Mais pedidos": aparece em destaque no cardápio */
  featured?: boolean;
};

export type Offer = {
  id: string;
  title: string;
  tag: string;
  emoji: string;
  photo?: string;
  price: number; // centavos
  normalPrice: number; // centavos
  days: number[]; // 0 = domingo ... 6 = sábado
  start: string; // "HH:MM"
  end: string;
  active: boolean;
  order: number;
};

export type Table = {
  id: string;
  name: string;
  token: string;
  billRequestedAt?: number;
  calledAt?: number;
};

export type Session = { id: string; tableId: string; openedAt: number; closedAt?: number };

export type Guest = {
  id: string;
  sessionId: string;
  name: string;
  phone?: string;
  status: "pendente" | "aprovado" | "recusado";
};

export type OrderStatus = "enviado" | "visto" | "entregue";

/** Uma opção escolhida, guardada no pedido com o nome e o preço do momento. */
export type ItemOpcao = { grupo: string; opcao: string; preco: number };

export type OrderItem = {
  id: string;
  productId: string;
  name: string;
  /** preço unitário, já com os extras */
  price: number;
  qty: number;
  cancelled: boolean;
  delivered?: boolean; // entregue à mesa (item a item)
  options?: ItemOpcao[];
};

export type Order = {
  id: string;
  sessionId: string;
  guestId: string | null; // null = lançado pelo garçom
  author: string;
  createdAt: number;
  status: OrderStatus;
  note: string;
  items: OrderItem[];
};

/** Faixa de funcionamento, em "HH:MM". */
export type Faixa = { start: string; end: string };
/** Um dia da semana: aberto ou fechado, com até 2 faixas (a segunda serve para o intervalo de almoço). */
export type DiaHorario = { open: boolean; slots: Faixa[] };

/**
 * Perfil público da loja. Vive em `establishment`, por isso chega ao cardápio público sem mais trabalho
 * (só o dono altera; o garçom não, por regra do banco). Tudo o que está aqui é visto por qualquer cliente.
 */
export type Perfil = {
  /** endereços públicos das imagens (armazenamento de fotos) */
  logo?: string;
  cover?: string;
  /** cor principal, "#rrggbb" */
  color?: string;
  address?: string;
  /** só dígitos com o indicativo do país, pronto para wa.me (ex.: 351912345678) */
  whatsapp?: string;
  /** 7 itens; o índice é o dia da semana (0 = domingo) */
  hours?: DiaHorario[];
  /** "Fechar agora": fecha a loja à mão, por cima do horário */
  closedNow?: boolean;
  /** `fee` e `minOrder` em centavos (0 = grátis / sem mínimo) */
  delivery?: { enabled: boolean; minMinutes: number; maxMinutes: number; fee: number; minOrder: number };
  pickup?: { enabled: boolean; minMinutes: number; maxMinutes: number };
};

export type DB = {
  version: number;
  establishment: { name: string; currency?: Currency } & Perfil;
  categories: Category[];
  products: Product[];
  offers: Offer[];
  tables: Table[];
  sessions: Session[];
  guests: Guest[];
  orders: Order[];
};

export type TableState = "livre" | "ocupada" | "conta" | "chamou";
