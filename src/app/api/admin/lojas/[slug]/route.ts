import { json, naoAutorizado, registarHistorico, requireSuperAdmin, seguro, tempPassword } from "@/lib/server-admin";
import { isPlanoId, PLANOS } from "@/lib/planos";
import { completaDia, proximoVencimento, validaAssinatura, type Ciclo, type EntradaAssinatura } from "@/lib/assinatura";

export const dynamic = "force-dynamic";
type Ctx = { params: { slug: string } };

/** Ficha da loja: notas internas e histórico (só o administrador). */
export const GET = (req: Request, ctx: Ctx) => seguro(() => ficha(req, ctx));
async function ficha(req: Request, { params }: Ctx) {
  const auth = await requireSuperAdmin(req);
  if (!auth) return naoAutorizado();
  const { sb } = auth;
  const [notas, historico] = await Promise.all([
    sb.from("lojas_notas").select("id,texto,autor,criado_em").eq("loja", params.slug).order("criado_em", { ascending: false }).limit(50),
    sb.from("lojas_historico").select("id,evento,detalhe,autor,criado_em").eq("loja", params.slug).order("criado_em", { ascending: false }).limit(50),
  ]);
  if (notas.error) return json({ erro: notas.error.message }, 500);
  if (historico.error) return json({ erro: historico.error.message }, 500);
  return json({ notas: notas.data, historico: historico.data });
}

type Corpo = {
  ativo?: boolean;
  resetSenha?: boolean;
  limiteMesas?: number;
  limiteGarcons?: number;
  plano?: string;
  moeda?: string;
  assinatura?: EntradaAssinatura;
  registarPagamento?: boolean;
  contacto?: { nome?: string | null; telefone?: string | null };
};

/** Altera a loja (estado, moeda, plano e limites, assinatura, contacto), regista pagamento ou redefine a senha do dono. */
export const PATCH = (req: Request, ctx: Ctx) => seguro(() => alterar(req, ctx));
async function alterar(req: Request, { params }: Ctx) {
  const auth = await requireSuperAdmin(req);
  if (!auth) return naoAutorizado();
  const { sb } = auth;
  const slug = params.slug;
  const b = (await req.json().catch(() => null)) as Corpo | null;
  const hist = (evento: string, detalhe: Record<string, unknown>) => registarHistorico(auth, slug, evento, detalhe);

  const { data: atual, error: eAtual } = await sb
    .from("lojas")
    .select("ativo,moeda,plano,limite_mesas,limite_garcons,assinatura_inicio,assinatura_dia,assinatura_vence,assinatura_valor,assinatura_ciclo,contacto_nome,contacto_telefone")
    .eq("slug", slug)
    .maybeSingle();
  if (eAtual) return json({ erro: eAtual.message }, 500);
  if (!atual) return json({ erro: "Loja não encontrada." }, 404);

  if (typeof b?.ativo === "boolean") {
    const { error } = await sb.from("lojas").update({ ativo: b.ativo }).eq("slug", slug);
    if (error) return json({ erro: error.message }, 500);
    if (b.ativo !== atual.ativo) await hist(b.ativo ? "reativada" : "suspensa", {});
    return json({ ok: true });
  }

  // moeda (e com ela o país): os preços e valores guardados ficam com os mesmos números
  if (b?.moeda !== undefined) {
    if (b.moeda !== "EUR" && b.moeda !== "BRL") return json({ erro: "Moeda inválida." }, 400);
    const { data: linha, error: eLer } = await sb.from("app_state").select("data,version").eq("id", slug).maybeSingle();
    if (eLer) return json({ erro: eLer.message }, 500);
    if (!linha) return json({ erro: "Loja não encontrada." }, 404);
    const dados = structuredClone(linha.data) as { establishment: { currency?: string } };
    if (dados.establishment.currency !== b.moeda) {
      dados.establishment.currency = b.moeda;
      // só grava se ninguém alterou a loja entretanto
      const { data: gravado, error } = await sb
        .from("app_state")
        .update({ data: dados, version: linha.version + 1, updated_at: new Date().toISOString() })
        .eq("id", slug)
        .eq("version", linha.version)
        .select("version");
      if (error || !gravado?.length) return json({ erro: error?.message ?? "A loja foi alterada entretanto. Tente de novo." }, 409);
    }
    const { error } = await sb.from("lojas").update({ moeda: b.moeda, pais: b.moeda === "EUR" ? "PT" : "BR" }).eq("slug", slug);
    if (error) return json({ erro: error.message }, 500);
    if (b.moeda !== atual.moeda) await hist("moeda", { moeda: { de: atual.moeda, para: b.moeda } });
    return json({ ok: true, moeda: b.moeda });
  }

  // plano e limites: mudar o plano troca os módulos da loja; os dados dela nunca são apagados
  if (b?.plano !== undefined || b?.limiteMesas !== undefined || b?.limiteGarcons !== undefined) {
    const mudar: Record<string, unknown> = {};
    const mudou: Record<string, { de: unknown; para: unknown }> = {};
    if (b.plano !== undefined) {
      if (!isPlanoId(b.plano)) return json({ erro: "Plano inválido." }, 400);
      mudar.plano = b.plano;
      mudar.modulos = PLANOS[b.plano].modulos;
      if (b.plano !== atual.plano) mudou.plano = { de: atual.plano, para: b.plano };
    }
    if (b.limiteMesas !== undefined) {
      const n = Math.floor(Number(b.limiteMesas));
      if (!Number.isFinite(n) || n < 1 || n > 500) return json({ erro: "O limite de mesas deve estar entre 1 e 500." }, 400);
      mudar.limite_mesas = n;
      if (n !== atual.limite_mesas) mudou.limite_mesas = { de: atual.limite_mesas, para: n };
    }
    if (b.limiteGarcons !== undefined) {
      const n = Math.floor(Number(b.limiteGarcons));
      if (!Number.isFinite(n) || n < 0 || n > 200) return json({ erro: "O limite de garçons deve estar entre 0 e 200." }, 400);
      mudar.limite_garcons = n;
      if (n !== atual.limite_garcons) mudou.limite_garcons = { de: atual.limite_garcons, para: n };
    }
    const { error } = await sb.from("lojas").update(mudar).eq("slug", slug);
    if (error) return json({ erro: error.message }, 500);
    if (Object.keys(mudou).length) await hist("plano_ou_limites", mudou);
    return json({ ok: true, ...mudar });
  }

  // datas, valor e ciclo da assinatura (à mão até haver cobrança automática)
  if (b?.assinatura) {
    const v = validaAssinatura(b.assinatura);
    if (!v.ok) return json({ erro: v.erro }, 400);
    // sem dia de vencimento definido, usa o dia em que assinou
    const dados = completaDia(v.dados, atual);
    if (!Object.keys(dados).length) return json({ ok: true });
    const mudou: Record<string, { de: unknown; para: unknown }> = {};
    for (const [k, para] of Object.entries(dados)) {
      const de = (atual as Record<string, unknown>)[k];
      if (de !== para) mudou[k.replace("assinatura_", "")] = { de, para };
    }
    const { error } = await sb.from("lojas").update(dados).eq("slug", slug);
    if (error) return json({ erro: error.message }, 500);
    if (Object.keys(mudou).length) await hist("assinatura", mudou);
    return json({ ok: true, ...dados });
  }

  // pagamento recebido: o próximo vencimento avança um ciclo, mantendo o dia de cobrança
  if (b?.registarPagamento) {
    if (!atual.assinatura_vence) return json({ erro: "Defina primeiro o próximo vencimento desta loja." }, 400);
    const ciclo = (atual.assinatura_ciclo as Ciclo) ?? "mensal";
    const novo = proximoVencimento(atual.assinatura_vence, ciclo, atual.assinatura_dia);
    const { error } = await sb.from("lojas").update({ assinatura_vence: novo }).eq("slug", slug);
    if (error) return json({ erro: error.message }, 500);
    await hist("pagamento", { vence_de: atual.assinatura_vence, vence_para: novo, valor: atual.assinatura_valor, ciclo });
    return json({ ok: true, assinatura_vence: novo });
  }

  if (b?.contacto) {
    const nome = b.contacto.nome === undefined ? undefined : (b.contacto.nome ?? "").trim() || null;
    const tel = b.contacto.telefone === undefined ? undefined : (b.contacto.telefone ?? "").trim() || null;
    if ((nome ?? "").length > 120) return json({ erro: "Nome do contacto muito longo (máximo 120)." }, 400);
    if ((tel ?? "").length > 40) return json({ erro: "Telefone muito longo (máximo 40)." }, 400);
    const mudar: Record<string, unknown> = {};
    if (nome !== undefined) mudar.contacto_nome = nome;
    if (tel !== undefined) mudar.contacto_telefone = tel;
    if (!Object.keys(mudar).length) return json({ ok: true });
    const { error } = await sb.from("lojas").update(mudar).eq("slug", slug);
    if (error) return json({ erro: error.message }, 500);
    await hist("contacto", { atualizado: Object.keys(mudar).map((k) => k.replace("contacto_", "")) });
    return json({ ok: true, ...mudar });
  }

  if (b?.resetSenha) {
    const { data: m } = await sb.from("membros").select("user_id").eq("loja", slug).eq("papel", "dono").limit(1).maybeSingle();
    if (!m) return json({ erro: "Esta loja ainda não tem dono." }, 404);
    const senha = tempPassword();
    const { error } = await sb.auth.admin.updateUserById(m.user_id, { password: senha, user_metadata: { trocar_senha: true } });
    if (error) return json({ erro: error.message }, 500);
    await hist("nova_senha_dono", {}); // a senha nunca vai para o histórico
    return json({ senhaTemporaria: senha });
  }

  return json({ erro: "Nada para alterar." }, 400);
}
