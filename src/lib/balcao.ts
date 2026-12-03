/**
 * Venda ao balcão: o cliente pede, paga e leva. Não abre mesa, não tem cardápio no telemóvel e nunca vai
 * para a cozinha (quem quer comida feita na hora senta-se: abre-se uma mesa).
 * As vendas ficam em `db.vendas`, à parte dos pedidos das mesas.
 */
import type { DB, Product, Venda } from "./types";
import { itemToKitchen, kitchenCfg } from "./utils";

export const balcaoLigado = (db: DB) => db.establishment.balcao?.enabled === true;

/** O produto precisa da cozinha? Só se sabe com a tela da cozinha ligada: marca do produto ou, na falta, da categoria. */
export const precisaCozinha = (db: DB, p: Product) => kitchenCfg(db).enabled && itemToKitchen(db, { productId: p.id });

export const vendeAoBalcao = (db: DB, p: Product) => p.available && !precisaCozinha(db, p);

export const totalVenda = (v: Pick<Venda, "items">) => v.items.reduce((s, i) => s + i.price * i.qty, 0);

/** Vendas válidas (não anuladas), das mais recentes para as mais antigas. */
export const vendasValidas = (db: DB) => (db.vendas ?? []).filter((v) => !v.anuladaEm).sort((a, b) => b.createdAt - a.createdAt);
