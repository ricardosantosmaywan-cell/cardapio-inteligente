"use client";
import { getSupabase, REMOTE } from "./supabase";
import { BUCKET, caminhoDeUrl, caminhoFoto } from "./foto-url";
import { compressImage, compressImageBlob } from "./utils";

/**
 * Fotos do cardápio.
 * Com Supabase: a foto é reduzida no navegador, enviada para o armazenamento e o estado da loja guarda só o endereço.
 * Sem Supabase (modo local de demonstração): continua a ser uma data URL no navegador, como antes.
 */
export async function salvarFoto(slug: string, file: File): Promise<string> {
  if (!REMOTE) return compressImage(file);
  const sb = getSupabase();
  if (!sb) throw new Error("Não foi possível enviar a foto. Tente de novo.");
  const blob = await compressImageBlob(file);
  const caminho = caminhoFoto(slug, crypto.randomUUID());
  const { error } = await sb.storage.from(BUCKET).upload(caminho, blob, { contentType: "image/jpeg", cacheControl: "31536000", upsert: false });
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
