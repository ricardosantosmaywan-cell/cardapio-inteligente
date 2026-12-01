import { emailDoAdmin, json, naoAutorizado, requireSuperAdmin, seguro } from "@/lib/server-admin";

export const dynamic = "force-dynamic";

/** Acrescenta uma nota interna à ficha da loja (só o administrador; o dono nunca a vê). */
export const POST = (req: Request, ctx: { params: { slug: string } }) =>
  seguro(async () => {
    const auth = await requireSuperAdmin(req);
    if (!auth) return naoAutorizado();
    const b = (await req.json().catch(() => null)) as { texto?: string } | null;
    const texto = (b?.texto ?? "").trim();
    if (!texto) return json({ erro: "Escreva a nota." }, 400);
    if (texto.length > 2000) return json({ erro: "A nota é muito longa (máximo 2000 caracteres)." }, 400);
    const { data: loja } = await auth.sb.from("lojas").select("slug").eq("slug", ctx.params.slug).maybeSingle();
    if (!loja) return json({ erro: "Loja não encontrada." }, 404);
    const { data, error } = await auth.sb
      .from("lojas_notas")
      .insert({ loja: ctx.params.slug, texto, autor: await emailDoAdmin(auth) })
      .select("id,texto,autor,criado_em")
      .single();
    if (error) return json({ erro: error.message }, 500);
    return json(data, 201);
  });
