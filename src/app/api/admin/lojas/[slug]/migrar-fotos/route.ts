import { json, naoAutorizado, registarHistorico, requireSuperAdmin, seguro } from "@/lib/server-admin";
import { BUCKET, caminhoFoto, ehDataUrl, extensaoDeMime, lerDataUrl } from "@/lib/foto-url";

export const dynamic = "force-dynamic";

type ComFoto = { photo?: string };

/**
 * Passa para o armazenamento as fotos que ainda estão dentro do estado da loja (data URLs) e troca-as pelo endereço público.
 * Pode correr mais de uma vez: só mexe em quem ainda tem data URL. Se a loja for alterada enquanto isto corre,
 * não grava nada e apaga o que enviou (devolve 409 para tentar de novo).
 */
export const POST = (req: Request, ctx: { params: { slug: string } }) =>
  seguro(async () => {
    const auth = await requireSuperAdmin(req);
    if (!auth) return naoAutorizado();
    const { sb } = auth;
    const slug = ctx.params.slug;

    const { data: linha, error } = await sb.from("app_state").select("data,version").eq("id", slug).maybeSingle();
    if (error) return json({ erro: error.message }, 500);
    if (!linha) return json({ erro: "Loja não encontrada." }, 404);

    const dados = structuredClone(linha.data) as { products?: ComFoto[]; offers?: ComFoto[] };
    const itens: ComFoto[] = [...(dados.products ?? []), ...(dados.offers ?? [])];
    const enviados: string[] = [];
    let migradas = 0;
    let ignoradas = 0;
    let bytes = 0;

    for (const it of itens) {
      if (!ehDataUrl(it.photo)) continue;
      const img = lerDataUrl(it.photo);
      if (!img || img.bytes.length > 1_048_576) {
        ignoradas++; // formato não aceite ou acima do limite do armazenamento: fica como está
        continue;
      }
      const caminho = caminhoFoto(slug, crypto.randomUUID()).replace(/\.jpg$/, `.${extensaoDeMime(img.mime)}`);
      const up = await sb.storage.from(BUCKET).upload(caminho, img.bytes, { contentType: img.mime, cacheControl: "31536000", upsert: false });
      if (up.error) {
        if (enviados.length) await sb.storage.from(BUCKET).remove(enviados);
        return json({ erro: `Não foi possível enviar uma foto: ${up.error.message}` }, 500);
      }
      enviados.push(caminho);
      it.photo = sb.storage.from(BUCKET).getPublicUrl(caminho).data.publicUrl;
      migradas++;
      bytes += img.bytes.length;
    }

    if (migradas === 0) return json({ ok: true, migradas: 0, ignoradas });

    // só grava se ninguém alterou a loja entretanto
    const { data: gravado, error: eGrava } = await sb
      .from("app_state")
      .update({ data: dados, version: linha.version + 1, updated_at: new Date().toISOString() })
      .eq("id", slug)
      .eq("version", linha.version)
      .select("version");
    if (eGrava || !gravado?.length) {
      await sb.storage.from(BUCKET).remove(enviados);
      return json({ erro: eGrava?.message ?? "A loja foi alterada enquanto as fotos eram migradas. Tente de novo." }, 409);
    }

    await registarHistorico(auth, slug, "fotos_migradas", { migradas, ignoradas, bytes });
    return json({ ok: true, migradas, ignoradas, bytes });
  });
