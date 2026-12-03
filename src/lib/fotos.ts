"use client";
"use client";
import { getSupabase, REMOTE } from "./supabase";
import { BUCKET, caminhoDeUrl, caminhoFoto, ehFotoDoArmazenamento } from "./foto-url";
import { compressImage, compressImageBlob } from "./utils";
import type { DB } from "./types";

/**
 * Fotos do cardápio.
 * Com Supabase: a foto é reduzida no navegador, enviada para o armazenamento e o estado da loja guarda só o endereço.
 * Sem Supabase (modo local de demonstração): continua a ser uma data URL no navegador, como antes.
 */
/**
 * `max`: lado maior em pixels (640 por omissão). `formato: "png"` mantém a transparência, para logótipos.
 */
export type OpcoesFoto = { max?: number; formato?: "jpeg" | "png" };

export async function salvarFoto(slug: string, file: Blob, opcoes: OpcoesFoto = {}): Promise<string> {
  const tipo = opcoes.formato === "png" ? "image/png" : "image/jpeg";
  if (!REMOTE) return compressImage(file, opcoes.max, tipo);
  const sb = getSupabase();
  if (!sb) throw new Error("Não foi possível enviar a foto. Tente de novo.");
  const blob = await compressImageBlob(file, opcoes.max, tipo);
  const caminho = caminhoFoto(slug, crypto.randomUUID(), opcoes.formato === "png" ? "png" : "jpg");
  const { error } = await sb.storage.from(BUCKET).upload(caminho, blob, { contentType: tipo, cacheControl: "31536000", upsert: false });
  if (error) {
    const msg = /row-level security|not authorized|permission/i.test(error.message)
      ? "Sem permissão para enviar fotos desta loja. Entre de novo como dono."
      : /size|too large|exceeded/i.test(error.message)
        ? "A foto é grande demais."
        : "Não foi possível enviar a foto. Tente de novo.";
    throw new Error(msg);
  }
  return sb.storage.from(BUCKET).getPublicUrl(caminho).data.publicUrl;
}

/**
 * Apaga uma foto do armazenamento (quando é trocada, removida ou o produto é apagado).
 * É só limpeza: se falhar, a foto fica órfã mas nada quebra. Fotos antigas (data URL) não têm ficheiro.
 */
export async function apagarFoto(url: string | null | undefined): Promise<void> {
  const caminho = caminhoDeUrl(url);
  if (!REMOTE || !caminho) return;
  try {
    await getSupabase()?.storage.from(BUCKET).remove([caminho]);
  } catch {
    /* limpeza: ignora */
  }
}

/* ---------------------------------------------------------------- mover fotos antigas para o armazenamento */

/** Foto que ainda precisa de mudar: imagem dentro do estado (data URL) ou ficheiro da própria app (ex.: /demo/…). */
export const needsMigration = (u?: string): u is string =>
  !!u && !ehFotoDoArmazenamento(u) && (u.startsWith("data:") || (u.startsWith("/") && !u.startsWith("//")));

/** Quantas fotos (produtos e ofertas) ainda precisam de mudar para o armazenamento. */
export const countToMigrate = (db: DB) =>
  db.products.filter((p) => needsMigration(p.photo)).length + db.offers.filter((o) => needsMigration(o.photo)).length;

/** Troca no estado os valores antigos pelos novos. */
export function applyPhotoMap(d: DB, map: Map<string, string>) {
  for (const p of d.products) if (p.photo && map.has(p.photo)) p.photo = map.get(p.photo);
  for (const o of d.offers) if (o.photo && map.has(o.photo)) o.photo = map.get(o.photo);
}

/**
 * Envia para o armazenamento todas as fotos antigas e só depois troca os valores no estado, de uma só vez.
 * Se alguma falhar, apaga o que já tinha enviado e não altera nada: nenhuma foto se perde.
 */
export async function migratePhotos(
  db: DB,
  slug: string,
  apply: (map: Map<string, string>) => void,
  onProgress?: (done: number, total: number) => void,
) {
  const olds = [...new Set([...db.products.map((p) => p.photo), ...db.offers.map((o) => o.photo)].filter(needsMigration))];
  const map = new Map<string, string>();
  try {
    for (const old of olds) {
      const r = await fetch(old);
      if (!r.ok) throw new Error("Não foi possível ler uma das fotos.");
      map.set(old, await salvarFoto(slug, await r.blob()));
      onProgress?.(map.size, olds.length);
    }
  } catch (e) {
    for (const url of map.values()) await apagarFoto(url);
    throw e;
  }
  const bytesBefore = JSON.stringify(db).length;
  const depois = structuredClone(db);
  applyPhotoMap(depois, map);
  apply(map);
  return { moved: olds.length, bytesBefore, bytesAfter: JSON.stringify(depois).length };
}
