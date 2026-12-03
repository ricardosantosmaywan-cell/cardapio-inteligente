import type { Currency, DB, KitchenConfig, KitchenStatus, Offer, Order, OrderItem, Session, Table, TableState } from "./types";

/** Moeda e idioma vêm da configuração da loja (padrão: Real, pt-BR). */
let CUR: Currency = "BRL";
export const setCurrency = (c: Currency | undefined) => {
  CUR = c === "EUR" ? "EUR" : "BRL";
};
export const currencySymbol = () => (CUR === "EUR" ? "€" : "R$");
export const locale = () => (CUR === "EUR" ? "pt-PT" : "pt-BR");

export const money = (cents: number) =>
  new Intl.NumberFormat(locale(), { style: "currency", currency: CUR }).format(cents / 100);

/**
 * Ids e tokens são gerados uma vez e repetidos se uma escrita no Supabase tiver
 * de ser refeita (conflito de versão), para o id devolvido ao cliente continuar válido.
 */
const ids: { record: string[] | null; replay: string[] | null } = { record: null, replay: null };
export function withIds<T>(record: string[] | null, replay: string[] | null, f: () => T): T {
  const prev = { ...ids };
  ids.record = record;
  ids.replay = replay ? [...replay] : null;
  try {
    return f();
  } finally {
    ids.record = prev.record;
    ids.replay = prev.replay;
  }
}
const stable = (gen: () => string) => {
  if (ids.replay?.length) return ids.replay.shift()!;
  const v = gen();
  ids.record?.push(v);
  return v;
};

export const uid = (p = "id") =>
  stable(() => `${p}_${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-3)}`);

export const token = () =>
  stable(() =>
    Array.from(crypto.getRandomValues(new Uint8Array(18)))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join(""),
  );

export const hhmm = (ts: number) =>
  new Date(ts).toLocaleTimeString(locale(), { hour: "2-digit", minute: "2-digit" });

export const ago = (ts: number) => {
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (s < 60) return `há ${s}s`;
  const m = Math.round(s / 60);
  if (m < 60) return `há ${m} min`;
  return `há ${Math.round(m / 60)} h`;
};

/** Iniciais do nome da loja (logotipo provisório). */
export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "•";

export const DAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

export const openSession = (db: DB, tableId: string): Session | undefined =>
  db.sessions.find((s) => s.tableId === tableId && !s.closedAt);

export const orderTotal = (o: Order) =>
  o.items.filter((i) => !i.cancelled).reduce((sum, i) => sum + i.price * i.qty, 0);

export const sessionTotal = (db: DB, sessionId: string) =>
  db.orders.filter((o) => o.sessionId === sessionId).reduce((sum, o) => sum + orderTotal(o), 0);

export const tableState = (db: DB, t: Table): TableState => {
  if (!openSession(db, t.id)) return "livre";
  if (t.billRequestedAt) return "conta";
  if (t.calledAt) return "chamou";
  return "ocupada";
};

const toMin = (s: string) => {
  const [h, m] = s.split(":").map(Number);
  return h * 60 + m;
};

/** Oferta visível ao cliente agora (dia e horário configurados). */
export const offerLive = (o: Offer, now = new Date()) => {
  if (!o.active || !o.days.includes(now.getDay())) return false;
  const cur = now.getHours() * 60 + now.getMinutes();
  const a = toMin(o.start);
  const b = toMin(o.end);
  return a <= b ? cur >= a && cur <= b : cur >= a || cur <= b;
};

export function beep() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine";
    o.frequency.value = 880;
    g.gain.value = 0.06;
    o.connect(g);
    g.connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.18);
  } catch {
    /* sem áudio */
  }
}

/** Desenha a imagem num canvas com o lado maior limitado a `max` pixels. */
function paraCanvas(file: Blob, max: number, fundo?: string): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Falha ao ler a imagem"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Imagem inválida"));
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.round(img.width * k);
        c.height = Math.round(img.height * k);
        const ctx = c.getContext("2d")!;
        if (fundo) {
          ctx.fillStyle = fundo; // o JPEG não tem transparência: sem isto, o fundo ficava preto
          ctx.fillRect(0, 0, c.width, c.height);
        }
        ctx.drawImage(img, 0, 0, c.width, c.height);
        resolve(c);
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

/** Reduz a foto enviada pelo dono antes de a guardar (PRD: imagens leves). Devolve uma data URL (modo local). */
export async function compressImage(file: Blob, max = 640, tipo: "image/jpeg" | "image/png" = "image/jpeg"): Promise<string> {
  return (await paraCanvas(file, max, tipo === "image/jpeg" ? "#fff" : undefined)).toDataURL(tipo, 0.75);
}

/** O mesmo, mas devolve o ficheiro (JPEG por omissão; PNG mantém a transparência de um logótipo), pronto a enviar para o armazenamento. */
export async function compressImageBlob(file: Blob, max = 640, tipo: "image/jpeg" | "image/png" = "image/jpeg"): Promise<Blob> {
  const c = await paraCanvas(file, max, tipo === "image/jpeg" ? "#fff" : undefined);
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("Falha ao preparar a imagem"))), tipo, 0.75));
}

export const parseMoney = (s: string) => Math.round(parseFloat(s.replace(",", ".")) * 100);
export const toMoneyInput = (c: number) => (c / 100).toFixed(2).replace(".", ",");

/** Pedidos antigos só tinham o estado do pedido inteiro. */
export const itemDelivered = (o: Order, i: OrderItem) => i.delivered ?? o.status === "entregue";

/* ---------- Cozinha ---------- */

export const KITCHEN_ALERT_DEFAULT = 15;

/** Configuração da tela da cozinha desta loja (desligada por defeito). */
export const kitchenCfg = (db: DB): KitchenConfig => ({
  enabled: db.establishment.kitchen?.enabled === true,
  alertMin: db.establishment.kitchen?.alertMin ?? KITCHEN_ALERT_DEFAULT,
});

/** Pedidos sem estado de cozinha contam como "novo". */
export const kitchenStatus = (o: Pick<Order, "kitchen">): KitchenStatus => o.kitchen ?? "novo";

/**
 * O item passa pela cozinha? Manda a marca do produto (ex.: coxinha já pronta) e, se não tiver, a da
 * categoria (ex.: bebidas). Ofertas e produtos que já não existem passam (mesma regra que app_private.item_cozinha).
 */
export const itemToKitchen = (db: DB, i: { productId: string }) => {
  if (i.productId.startsWith("offer:")) return true;
  const p = db.products.find((x) => x.id === i.productId);
  if (!p) return true;
  const skip = p.skipKitchen ?? db.categories.find((x) => x.id === p.categoryId)?.skipKitchen;
  return skip !== true;
};

/** O pedido tem algum item ativo que passa pela cozinha. */
export const orderHasKitchen = (db: DB, o: Pick<Order, "items">) => o.items.some((i) => !i.cancelled && itemToKitchen(db, i));

/** A cozinha está ligada e este pedido passa por ela. */
export const inKitchen = (db: DB, o: Pick<Order, "items">) => kitchenCfg(db).enabled && orderHasKitchen(db, o);

export const KITCHEN_LABEL: Record<KitchenStatus, string> = { novo: "Novo", preparo: "Em preparação", pronto: "Pronto" };

/** Minutos inteiros desde `ts`. */
export const minutesSince = (ts: number, now = Date.now()) => Math.max(0, Math.floor((now - ts) / 60000));
