"use client";
import Link from "next/link";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { getSupabase, REMOTE } from "@/lib/supabase";
import { ArrowLeft, Check, Copy, ExternalLink, KeyRound, LayoutGrid, LogOut, Pause, Pencil, Play, Plus, Store, UserRound } from "lucide-react";
import { ClientOnly, Copiavel, EmptyState, ErrorState, Modal, Skeleton, useToast } from "@/components/ui";
import { BotaoSenha } from "@/components/senha";
import { DadosCliente } from "@/components/dados-cliente";
import {
  adicionarNotaLocal, createLocal, fichaLocal, listLocal, registarPagamentoLocal, setAssinaturaLocal, setAtivoLocal, setContactoLocal,
  setMoedaLocal, setPlanoLocal, usadasLocal, type EventoLoja, type NotaLoja,
} from "@/lib/local-lojas";
import { isPlanoId, PLANO_IDS, PLANOS, PRECO_SUGERIDO, temModuloEm, type PlanoId } from "@/lib/planos";
import {
  DIAS_GRATIS, diasAtraso, diasEntre, formatData, formatValor, hojeISO, parseValor, proximoVencimento, situacao, somaDias, textoVencimento, valorParaCampo,
  type Ciclo, type EntradaAssinatura, type Situacao,
} from "@/lib/assinatura";

type Loja = {
  slug: string; nome: string; moeda: "BRL" | "EUR"; ativo: boolean; criado_em: string; donos: string[];
  limite_mesas: number; mesas_usadas: number;
  plano: PlanoId; modulos: string[]; limite_garcons: number; garcons_usados: number;
  assinatura_inicio: string | null; assinatura_dia: number | null; assinatura_vence: string | null;
  assinatura_valor: number | null; assinatura_ciclo: Ciclo;
  contacto_nome: string | null; contacto_telefone: string | null;
};
type Criada = { slug: string; nome: string; senhaTemporaria?: string; donoJaExistia?: boolean; email?: string; plano: PlanoId; moeda: "BRL" | "EUR" };
type Mudanca = { plano?: PlanoId; limiteMesas?: number; limiteGarcons?: number };
type Ficha = { notas: NotaLoja[]; historico: EventoLoja[] };
const NOME_MOEDA = { EUR: "Euro (€)", BRL: "Real (R$)" } as const;

const slugify = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);

async function api<T>(path: string, method: string, body?: unknown): Promise<T> {
  const { data } = await getSupabase()!.auth.getSession();
  const r = await fetch(path, {
    method,
    headers: { "content-type": "application/json", authorization: `Bearer ${data.session?.access_token ?? ""}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (r.status === 403) throw new Error("Sua sessão expirou ou você não tem permissão. Clique em Sair e entre de novo.");
  if (!r.ok) throw new Error(j.erro || "Erro inesperado.");
  return j as T;
}

type Novo = { nome: string; slug: string; moeda: "BRL" | "EUR"; mesas: number; emailDono: string; plano: PlanoId; assinatura: EntradaAssinatura };

/** Duas origens para a mesma tela: Supabase (real) ou localStorage (modo local). */
type Backend = {
  local: boolean;
  listar: () => Promise<Loja[]>;
  criar: (n: Novo) => Promise<{ slug: string; senhaTemporaria?: string; donoJaExistia?: boolean }>;
  alternar: (slug: string, ativo: boolean) => Promise<void>;
  /** plano e limites da loja (mudar o plano troca os módulos; nada é apagado) */
  alterarPlano: (slug: string, m: Mudanca) => Promise<void>;
  /** muda a moeda e o país da loja; os números dos preços não são convertidos */
  alterarMoeda: (slug: string, moeda: Loja["moeda"]) => Promise<void>;
  alterarAssinatura: (slug: string, e: EntradaAssinatura) => Promise<void>;
  /** pagamento recebido: o próximo vencimento avança um ciclo */
  registarPagamento: (slug: string) => Promise<void>;
  alterarContacto: (slug: string, c: { nome: string; telefone: string }) => Promise<void>;
  ficha: (slug: string) => Promise<Ficha>;
  adicionarNota: (slug: string, texto: string) => Promise<void>;
  /** passa as fotos que ainda estão dentro do estado da loja para o armazenamento (só com Supabase) */
  migrarFotos?: (slug: string) => Promise<{ migradas: number; ignoradas: number }>;
  redefinir?: (slug: string) => Promise<string>;
};

const remoteBackend: Backend = {
  local: false,
  listar: () => api<Loja[]>("/api/admin/lojas", "GET"),
  criar: (n) => api("/api/admin/lojas", "POST", n),
  alternar: async (slug, ativo) => void (await api(`/api/admin/lojas/${slug}`, "PATCH", { ativo })),
  alterarPlano: async (slug, m) => void (await api(`/api/admin/lojas/${slug}`, "PATCH", m)),
  alterarMoeda: async (slug, moeda) => void (await api(`/api/admin/lojas/${slug}`, "PATCH", { moeda })),
  alterarAssinatura: async (slug, assinatura) => void (await api(`/api/admin/lojas/${slug}`, "PATCH", { assinatura })),
  registarPagamento: async (slug) => void (await api(`/api/admin/lojas/${slug}`, "PATCH", { registarPagamento: true })),
  alterarContacto: async (slug, contacto) => void (await api(`/api/admin/lojas/${slug}`, "PATCH", { contacto })),
  ficha: (slug) => api<Ficha>(`/api/admin/lojas/${slug}`, "GET"),
  adicionarNota: async (slug, texto) => void (await api(`/api/admin/lojas/${slug}/notas`, "POST", { texto })),
  migrarFotos: (slug) => api(`/api/admin/lojas/${slug}/migrar-fotos`, "POST", {}),
  redefinir: async (slug) => (await api<{ senhaTemporaria: string }>(`/api/admin/lojas/${slug}`, "PATCH", { resetSenha: true })).senhaTemporaria,
};

const localBackend: Backend = {
  local: true,
  listar: async () => listLocal().map((l) => ({ ...l, donos: [], mesas_usadas: usadasLocal(l.slug), garcons_usados: 0 })),
  criar: async (n) => {
    createLocal(n);
    return { slug: n.slug };
  },
  alternar: async (slug, ativo) => setAtivoLocal(slug, ativo),
  alterarPlano: async (slug, m) => {
    if (m.plano !== undefined && !isPlanoId(m.plano)) throw new Error("Plano inválido.");
    if (m.limiteMesas !== undefined && (!Number.isFinite(m.limiteMesas) || m.limiteMesas < 1 || m.limiteMesas > 500)) throw new Error("O limite de mesas deve estar entre 1 e 500.");
    if (m.limiteGarcons !== undefined && (!Number.isFinite(m.limiteGarcons) || m.limiteGarcons < 0 || m.limiteGarcons > 200)) throw new Error("O limite de garçons deve estar entre 0 e 200.");
    if (slug !== "demo") setPlanoLocal(slug, m);
  },
  alterarMoeda: async (slug, moeda) => void (slug !== "demo" && setMoedaLocal(slug, moeda)),
  alterarAssinatura: async (slug, e) => void (slug !== "demo" && setAssinaturaLocal(slug, e)),
  registarPagamento: async (slug) => void registarPagamentoLocal(slug),
  alterarContacto: async (slug, c) => setContactoLocal(slug, c),
  ficha: async (slug) => fichaLocal(slug),
  adicionarNota: async (slug, texto) => void adicionarNotaLocal(slug, texto),
};

function Login({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr("");
    const { error } = await getSupabase()!.auth.signInWithPassword({ email: email.trim(), password: senha });
    setBusy(false);
    if (error) setErr("E-mail ou senha incorretos.");
    else onDone();
  };
  return (
    <div className="screen-center">
      <span className="logo xl" style={{ alignSelf: "center", borderRadius: 22 }} aria-hidden="true"><Store size={34} /></span>
      <div className="center stack" style={{ gap: 4 }}>
        <h1>Administração</h1>
        <p className="muted">Plataforma Cardápio inteligente</p>
      </div>
      <form className="stack" onSubmit={submit}>
        <div className="field"><label htmlFor="ae">E-mail<span className="req"> *</span></label><input id="ae" className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
        <div className="field"><label htmlFor="as">Senha<span className="req"> *</span></label><input id="as" className="input" type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} required /></div>
        {err && <div className="alert bad" role="alert">{err}</div>}
        <button className="btn primary block" disabled={busy}>{busy ? "Entrando…" : "Entrar"}</button>
      </form>
    </div>
  );
}

/* ---------------------------------------------------------------- campos da assinatura (nova loja e ficha) */

type CamposAss = { inicio: string; dia: string; vence: string; valor: string; ciclo: Ciclo };

/** Converte os campos do formulário no que a API espera. Devolve texto de erro se algo estiver mal. */
function paraEntrada(c: CamposAss): EntradaAssinatura | string {
  const valor = parseValor(c.valor);
  if (Number.isNaN(valor)) return "Valor inválido. Use por exemplo 29,90.";
  const dia = c.dia.trim() === "" ? null : Number(c.dia);
  return { inicio: c.inicio || null, dia, vence: c.vence || null, valor, ciclo: c.ciclo };
}

function NovaLoja({ backend, onClose, onCriada, onCopiar }: { backend: Backend; onClose: () => void; onCriada: (c: Criada) => void; onCopiar: (t: string) => void }) {
  const hoje = hojeISO();
  const [nome, setNome] = useState("");
  const [slug, setSlug] = useState("");
  const [slugManual, setSlugManual] = useState(false);
  const [moeda, setMoeda] = useState<"BRL" | "EUR">("EUR"); // o mercado atual é Portugal
  const [plano, setPlano] = useState<PlanoId>("mesa");
  const [mesas, setMesas] = useState("5");
  const [email, setEmail] = useState("");
  const [ass, setAss] = useState<CamposAss>({ inicio: hoje, dia: "", vence: somaDias(hoje, DIAS_GRATIS), valor: "", ciclo: "mensal" });
  const [venceManual, setVenceManual] = useState(false);
  const [valorManual, setValorManual] = useState<string | null>(null);
  // o preço sugerido acompanha o plano, a moeda e o ciclo, até o administrador escrever o seu
  const sugerido = ass.ciclo === "mensal" ? PRECO_SUGERIDO[moeda][plano] : undefined;
  const valor = valorManual ?? (sugerido ? valorParaCampo(sugerido) : "");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const slugErr = /já existe/i.test(err);
  const comMesa = PLANOS[plano].modulos.includes("mesa");

  // o primeiro vencimento fica no fim do período grátis, contado da entrada, até o administrador o editar à mão
  const mudaAss = (p: Partial<CamposAss>) =>
    setAss((a) => {
      const n = { ...a, ...p };
      if (!venceManual && p.inicio) n.vence = somaDias(p.inicio, DIAS_GRATIS);
      return n;
    });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr("");
    // no fim do período grátis, os pagamentos seguintes caem no dia desse primeiro vencimento, e não no da entrada
    const entrada = paraEntrada({ ...ass, valor, dia: !venceManual && ass.vence ? String(Number(ass.vence.slice(8, 10))) : ass.dia });
    if (typeof entrada === "string") return setErr(entrada);
    setBusy(true);
    try {
      const r = await backend.criar({ nome, slug, moeda, mesas: Number(mesas), emailDono: email, plano, assinatura: entrada });
      onCriada({ ...r, nome, email: email.trim() || undefined, plano, moeda });
    } catch (e) {
      setErr((e as Error).message);
    }
    setBusy(false);
  };

  return (
    <Modal title="Nova loja" onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        {err && !slugErr && <div className="alert bad" role="alert">{err}</div>}
        <div className="field">
          <label htmlFor="ln">Nome da loja<span className="req"> *</span></label>
          <input id="ln" className="input" value={nome} placeholder="Ex.: Hamburgueria do Zé" onChange={(e) => { setNome(e.target.value); if (!slugManual) setSlug(slugify(e.target.value)); }} required />
        </div>
        <div className={`field${slugErr ? " error" : ""}`}>
          <label htmlFor="ls">Endereço (link da loja)</label>
          <input id="ls" className="input" value={slug} onChange={(e) => { setSlugManual(true); setSlug(slugify(e.target.value)); }} required />
          {slugErr ? <span className="error-text">Este endereço já existe. Escolha outro.</span> : <span className="hint">Gerado a partir do nome. Você pode editar.</span>}
          <span className="hint">Prévia: <code>/l/{slug || "endereço"}</code></span>
        </div>
        <div className="field">
          <label htmlFor="lp">Plano</label>
          <select id="lp" className="select" value={plano} onChange={(e) => { const p = e.target.value as PlanoId; setPlano(p); setMesas(String(PLANOS[p].limiteMesas)); }}>
            {PLANO_IDS.map((id) => <option key={id} value={id}>{PLANOS[id].nome}</option>)}
          </select>
          <span className="hint">Define o que a loja pode usar. Pode mudar depois, sem apagar dados.</span>
        </div>
        <div className="row" style={{ alignItems: "flex-start" }}>
          <div className="field grow">
            <label htmlFor="lm">Moeda</label>
            <select id="lm" className="select" value={moeda} onChange={(e) => setMoeda(e.target.value as "BRL" | "EUR")}>
              <option value="EUR">Euro (€)</option>
              <option value="BRL">Real (R$)</option>
            </select>
          </div>
          {comMesa && (
            <div className="field grow">
              <label htmlFor="lt">Mesas contratadas</label>
              <input id="lt" className="input" type="number" min={1} max={60} value={mesas} onChange={(e) => setMesas(e.target.value)} required />
              <span className="hint">De 1 a 60. É o limite de mesas da loja; você pode aumentar depois. Garçons: {PLANOS[plano].limiteGarcons} neste plano.</span>
            </div>
          )}
        </div>

        <fieldset className="stack" style={{ border: "1px solid var(--line)", borderRadius: 12, padding: 14, margin: 0 }}>
          <legend style={{ padding: "0 6px", fontWeight: 600 }}>Assinatura (opcional)</legend>
          <div className="row" style={{ alignItems: "flex-start" }}>
            <div className="field grow">
              <label htmlFor="li">Assinou em</label>
              <input id="li" className="input" type="date" value={ass.inicio} onChange={(e) => mudaAss({ inicio: e.target.value })} />
            </div>
            <div className="field grow">
              <label htmlFor="lc">Ciclo</label>
              <select id="lc" className="select" value={ass.ciclo} onChange={(e) => mudaAss({ ciclo: e.target.value as Ciclo })}>
                <option value="mensal">Mensal</option>
                <option value="anual">Anual</option>
              </select>
            </div>
          </div>
          <div className="row" style={{ alignItems: "flex-start" }}>
            <div className="field grow">
              <label htmlFor="lv">Primeiro vencimento</label>
              <input id="lv" className="input" type="date" value={ass.vence} onChange={(e) => { setVenceManual(true); setAss({ ...ass, vence: e.target.value }); }} />
            </div>
            <div className="field grow">
              <label htmlFor="lval">Valor ({moeda === "EUR" ? "€" : "R$"})</label>
              <input id="lval" className="input" inputMode="decimal" placeholder="Ex.: 100,00" value={valor} onChange={(e) => setValorManual(e.target.value)} />
            </div>
          </div>
          <span className="hint">Os primeiros {DIAS_GRATIS} dias são grátis, contados da data de entrada. {sugerido ? "O valor é o sugerido para o plano; pode alterá-lo." : "Escreva o valor combinado."} Dá para mudar na ficha da loja.</span>
        </fieldset>

        {backend.local ? (
          <div className="alert info small">Modo local: o login do dono é simulado (qualquer e-mail e senha entram). Com o Supabase configurado, aqui criamos o acesso real do dono.</div>
        ) : (
          <div className="field">
            <label htmlFor="le">E-mail do dono (opcional)</label>
            <input id="le" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="dono@loja.com" />
            <span className="hint">Criamos o acesso do dono com uma senha temporária que aparece uma única vez.</span>
          </div>
        )}
        <DadosCliente plano={plano} moeda={moeda} onCopiar={onCopiar} />
        <div className="row">
          <button type="button" className="btn grow" onClick={onClose}>Cancelar</button>
          <button className="btn primary grow" disabled={busy}>{busy ? "Criando…" : "Criar loja"}</button>
        </div>
      </form>
    </Modal>
  );
}

function PlanoLimites({ loja, onClose, onSalvar }: { loja: Loja; onClose: () => void; onSalvar: (m: Mudanca) => Promise<string | void> }) {
  const [plano, setPlano] = useState<PlanoId>(loja.plano);
  const [mesas, setMesas] = useState(String(loja.limite_mesas));
  const [garcons, setGarcons] = useState(String(loja.limite_garcons));
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const comMesa = PLANOS[plano].modulos.includes("mesa");
  const vMesas = Math.floor(Number(mesas));
  const vGarcons = Math.floor(Number(garcons));
  const abaixoMesas = comMesa && Number.isFinite(vMesas) && vMesas < loja.mesas_usadas;
  const abaixoGarcons = comMesa && Number.isFinite(vGarcons) && vGarcons < loja.garcons_usados;
  const perde = !comMesa && temModuloEm(loja.modulos, "mesa");
  return (
    <Modal title="Plano e limites" onClose={onClose}>
      <p>Loja <b>{loja.nome}</b>.</p>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setErr("");
          const m: Mudanca = {};
          if (plano !== loja.plano) m.plano = plano;
          if (comMesa && vMesas !== loja.limite_mesas) m.limiteMesas = vMesas;
          if (comMesa && vGarcons !== loja.limite_garcons) m.limiteGarcons = vGarcons;
          const r = Object.keys(m).length ? await onSalvar(m) : onClose();
          if (r) setErr(r);
          setBusy(false);
        }}
      >
        <div className="field">
          <label htmlFor="pl">Plano</label>
          <select id="pl" className="select" value={plano} onChange={(e) => setPlano(e.target.value as PlanoId)}>
            {PLANO_IDS.map((id) => <option key={id} value={id}>{PLANOS[id].nome}</option>)}
          </select>
        </div>
        {comMesa && (
          <div className="row" style={{ alignItems: "flex-start" }}>
            <div className="field grow">
              <label htmlFor="lim">Mesas contratadas</label>
              <input id="lim" className="input" type="number" min={1} max={500} value={mesas} onChange={(e) => setMesas(e.target.value)} required />
              <span className="hint">Em uso: {loja.mesas_usadas}. De 1 a 500.</span>
            </div>
            <div className="field grow">
              <label htmlFor="lgar">Garçons</label>
              <input id="lgar" className="input" type="number" min={0} max={200} value={garcons} onChange={(e) => setGarcons(e.target.value)} required />
              <span className="hint">Em uso: {loja.garcons_usados}. De 0 a 200.</span>
            </div>
          </div>
        )}
        {perde && <div className="alert warn small">Este plano não inclui a Mesa. As mesas, os garçons e os pedidos ficam guardados, mas deixam de funcionar até a loja voltar a um plano com Mesa.</div>}
        {(abaixoMesas || abaixoGarcons) && <div className="alert warn small">A loja já usa mais do que este limite. Nada é apagado, mas o dono não poderá criar novos até ficar abaixo dele.</div>}
        {err && <div className="alert bad" role="alert">{err}</div>}
        <div className="row">
          <button type="button" className="btn grow" onClick={onClose}>Cancelar</button>
          <button className="btn primary grow" disabled={busy || (comMesa && (!Number.isFinite(vMesas) || !Number.isFinite(vGarcons)))}>{busy ? "Salvando…" : "Salvar"}</button>
        </div>
      </form>
    </Modal>
  );
}

function MudarMoeda({ loja, onClose, onSalvar }: { loja: Loja; onClose: () => void; onSalvar: (m: Loja["moeda"]) => Promise<string | void> }) {
  const nova: Loja["moeda"] = loja.moeda === "EUR" ? "BRL" : "EUR";
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Modal title={`Mudar para ${NOME_MOEDA[nova]}?`} onClose={onClose}>
      <p>A loja <b>{loja.nome}</b> está em {NOME_MOEDA[loja.moeda]}. O país passa a ser {nova === "EUR" ? "Portugal" : "o Brasil"}.</p>
      <div className="alert warn small"><b>Os valores não são convertidos.</b> Um preço de 25,00 continua a ser 25,00, agora em {nova === "EUR" ? "euros" : "reais"}. Isto inclui produtos, taxa de entrega, pedido mínimo, pedidos antigos e o valor da assinatura.</div>
      <p className="small muted">Depois reveja os preços e confirme o número de WhatsApp no perfil da loja: tem de ser {nova === "EUR" ? "de Portugal" : "do Brasil"}.</p>
      {err && <div className="alert bad" role="alert">{err}</div>}
      <div className="row">
        <button className="btn grow" onClick={onClose}>Cancelar</button>
        <button
          className="btn primary grow"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setErr("");
            const r = await onSalvar(nova);
            if (r) { setErr(r); setBusy(false); }
          }}
        >
          {busy ? "Mudando…" : "Mudar moeda"}
        </button>
      </div>
    </Modal>
  );
}

/* ---------------------------------------------------------------- situação da assinatura */

const SIT_BADGE: Record<Situacao, string> = { sem: "", ok: "ok", breve: "warn", atraso: "bad" };

function Vencimento({ loja, hoje }: { loja: Loja; hoje: string }) {
  const s = situacao(loja.assinatura_vence, hoje);
  if (s === "sem") return <span className="muted">—</span>;
  return (
    <div className="stack" style={{ gap: 4, alignItems: "flex-start" }}>
      <span style={{ fontVariantNumeric: "tabular-nums", fontWeight: 600 }}>{formatData(loja.assinatura_vence, loja.moeda)}</span>
      <span className={`badge ${SIT_BADGE[s]}`}>{textoVencimento(loja.assinatura_vence, hoje)}</span>
    </div>
  );
}

/** Texto legível de um evento do histórico. */
function descreveEvento(e: EventoLoja, moeda: string): string {
  const d = e.detalhe as Record<string, { de?: unknown; para?: unknown } | unknown>;
  const par = (k: string, f: (v: unknown) => string) => {
    const x = d[k] as { de?: unknown; para?: unknown } | undefined;
    return x ? `${f(x.de)} → ${f(x.para)}` : "";
  };
  const txt = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : String(v));
  const data = (v: unknown) => formatData(typeof v === "string" ? v : null, moeda);
  switch (e.evento) {
    case "criada": return `Loja criada no plano ${PLANOS[(d.plano as PlanoId)]?.nome ?? txt(d.plano)}.`;
    case "suspensa": return "Loja suspensa.";
    case "reativada": return "Loja reativada.";
    case "nova_senha_dono": return "Nova senha temporária gerada para o dono.";
    case "fotos_migradas": return `Fotos migradas para o armazenamento: ${txt(d.migradas)}.`;
    case "contacto": return `Contacto atualizado (${((d.atualizado as string[]) ?? []).join(", ")}).`;
    case "pagamento": return `Pagamento registado. Vencimento: ${data(d.vence_de)} → ${data(d.vence_para)}.`;
    case "moeda": return `Moeda: ${par("moeda", (v) => NOME_MOEDA[v as Loja["moeda"]] ?? txt(v))}`;
    case "plano_ou_limites": {
      const p = [
        d.plano ? `Plano: ${par("plano", (v) => PLANOS[v as PlanoId]?.nome ?? txt(v))}` : "",
        d.limite_mesas ? `Mesas: ${par("limite_mesas", txt)}` : "",
        d.limite_garcons ? `Garçons: ${par("limite_garcons", txt)}` : "",
      ].filter(Boolean);
      return p.join(" · ");
    }
    case "assinatura": {
      const p = [
        d.inicio ? `Assinou em: ${par("inicio", data)}` : "",
        d.vence ? `Próximo vencimento: ${par("vence", data)}` : "",
        d.dia ? `Dia do vencimento: ${par("dia", txt)}` : "",
        d.valor ? `Valor: ${par("valor", (v) => formatValor(typeof v === "number" ? v : null, moeda))}` : "",
        d.ciclo ? `Ciclo: ${par("ciclo", txt)}` : "",
      ].filter(Boolean);
      return p.join(" · ");
    }
    default: return e.evento;
  }
}

const quando = (iso: string, moeda: string) =>
  new Date(iso).toLocaleString(moeda === "EUR" ? "pt-PT" : "pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

/* ---------------------------------------------------------------- ficha da loja (informações da loja escolhida) */

function FichaLoja({ loja, backend, hoje, onMudou }: { loja: Loja; backend: Backend; hoje: string; onMudou: () => Promise<void> }) {
  const toast = useToast();
  const [ficha, setFicha] = useState<Ficha | null>(null);
  const [erroFicha, setErroFicha] = useState("");
  const [ass, setAss] = useState<CamposAss>({
    inicio: loja.assinatura_inicio ?? "", dia: loja.assinatura_dia ? String(loja.assinatura_dia) : "", vence: loja.assinatura_vence ?? "",
    valor: valorParaCampo(loja.assinatura_valor), ciclo: loja.assinatura_ciclo,
  });
  // Depois de gravar (ou de registar um pagamento) o formulário acompanha a loja. Sem isto, o campo do
  // vencimento ficava com a data antiga e um novo "Salvar" desfazia o pagamento.
  useEffect(() => {
    setAss({
      inicio: loja.assinatura_inicio ?? "", dia: loja.assinatura_dia ? String(loja.assinatura_dia) : "", vence: loja.assinatura_vence ?? "",
      valor: valorParaCampo(loja.assinatura_valor), ciclo: loja.assinatura_ciclo,
    });
  }, [loja.assinatura_inicio, loja.assinatura_dia, loja.assinatura_vence, loja.assinatura_valor, loja.assinatura_ciclo]);
  const [contacto, setContacto] = useState({ nome: loja.contacto_nome ?? "", telefone: loja.contacto_telefone ?? "" });
  const [nota, setNota] = useState("");
  const [erro, setErro] = useState("");
  const [confirmaPag, setConfirmaPag] = useState(false);
  const [busy, setBusy] = useState(false);
  const demo = loja.slug === "demo";

  const carregarFicha = useCallback(async () => {
    try {
      setFicha(await backend.ficha(loja.slug));
      setErroFicha("");
    } catch (e) {
      setErroFicha((e as Error).message);
    }
  }, [backend, loja.slug]);
  // moeda, plano, limites e estado mudam fora da ficha: o histórico volta a ser lido
  useEffect(() => void carregarFicha(), [carregarFicha, loja.moeda, loja.plano, loja.limite_mesas, loja.limite_garcons, loja.ativo]);

  const executa = async (f: () => Promise<void>, ok: string) => {
    setBusy(true);
    setErro("");
    try {
      await f();
      if (ok) toast.show(ok);
      await onMudou();
      await carregarFicha();
    } catch (e) {
      setErro((e as Error).message);
    }
    setBusy(false);
  };

  const salvarAss = (e: FormEvent) => {
    e.preventDefault();
    const entrada = paraEntrada(ass);
    if (typeof entrada === "string") return setErro(entrada);
    void executa(() => backend.alterarAssinatura(loja.slug, entrada), "Assinatura atualizada");
  };

  const novoVence = loja.assinatura_vence ? proximoVencimento(loja.assinatura_vence, loja.assinatura_ciclo, loja.assinatura_dia) : null;
  const atraso = diasAtraso(loja.assinatura_vence, hoje);

  return (
    <>
      {demo && <div className="alert info small">A loja de demonstração não tem assinatura.</div>}
      {erro && <div className="alert bad" role="alert">{erro}</div>}

      <section className="card stack" aria-label="Assinatura">
        <h3>Assinatura</h3>
        <form className="stack" onSubmit={salvarAss}>
          <div className="row" style={{ alignItems: "flex-start" }}>
            <div className="field grow">
              <label htmlFor="fi">Assinou em</label>
              <input id="fi" className="input" type="date" value={ass.inicio} onChange={(e) => setAss({ ...ass, inicio: e.target.value })} disabled={demo} />
            </div>
            <div className="field grow">
              <label htmlFor="fd">Dia do vencimento</label>
              <input id="fd" className="input" type="number" min={1} max={31} value={ass.dia} onChange={(e) => setAss({ ...ass, dia: e.target.value })} disabled={demo} />
              <span className="hint">Vazio: usa o dia em que assinou.</span>
            </div>
            <div className="field grow">
              <label htmlFor="fc">Ciclo</label>
              <select id="fc" className="select" value={ass.ciclo} onChange={(e) => setAss({ ...ass, ciclo: e.target.value as Ciclo })} disabled={demo}>
                <option value="mensal">Mensal</option>
                <option value="anual">Anual</option>
              </select>
            </div>
          </div>
          <div className="row" style={{ alignItems: "flex-start" }}>
            <div className="field grow">
              <label htmlFor="fv">Próximo vencimento</label>
              <input id="fv" className="input" type="date" value={ass.vence} onChange={(e) => setAss({ ...ass, vence: e.target.value })} disabled={demo} />
            </div>
            <div className="field grow">
              <label htmlFor="fval">Valor ({loja.moeda === "EUR" ? "€" : "R$"})</label>
              <input id="fval" className="input" inputMode="decimal" placeholder="Ex.: 100,00" value={ass.valor} onChange={(e) => setAss({ ...ass, valor: e.target.value })} disabled={demo} />
            </div>
          </div>
          <div className="row wrap">
            <button className="btn primary" disabled={busy || demo}>Salvar assinatura</button>
            {!confirmaPag ? (
              <button type="button" className="btn" disabled={busy || demo || !loja.assinatura_vence} onClick={() => setConfirmaPag(true)}>Registar pagamento</button>
            ) : (
              <span className="row wrap" style={{ gap: 8 }} role="group" aria-label="Confirmar pagamento">
                <span className="small">O vencimento passa de <b>{formatData(loja.assinatura_vence, loja.moeda)}</b> para <b>{formatData(novoVence, loja.moeda)}</b>.</span>
                <button type="button" className="btn primary sm" disabled={busy} onClick={() => { setConfirmaPag(false); void executa(() => backend.registarPagamento(loja.slug), "Pagamento registado"); }}>Confirmar</button>
                <button type="button" className="btn sm" onClick={() => setConfirmaPag(false)}>Cancelar</button>
              </span>
            )}
          </div>
          {!loja.assinatura_vence && !demo && <span className="hint">Defina o próximo vencimento para poder registar pagamentos.</span>}
          {atraso > 0 && !confirmaPag && <span className="hint">Está {atraso} {atraso === 1 ? "dia" : "dias"} em atraso. Cada pagamento registado avança um ciclo ({loja.assinatura_ciclo === "anual" ? "um ano" : "um mês"}), mesmo que o vencimento continue no passado.</span>}
          {loja.assinatura_valor !== null && <span className="hint">Valor atual: {formatValor(loja.assinatura_valor, loja.moeda)} ({loja.assinatura_ciclo}).</span>}
        </form>
      </section>

      <section className="card stack" aria-label="Contacto">
        <h3>Contacto</h3>
        <form
          className="row wrap"
          style={{ alignItems: "flex-end" }}
          onSubmit={(e) => { e.preventDefault(); void executa(() => backend.alterarContacto(loja.slug, contacto), "Contacto atualizado"); }}
        >
          <div className="field grow">
            <label htmlFor="cn">Nome</label>
            <input id="cn" className="input" value={contacto.nome} maxLength={120} onChange={(e) => setContacto({ ...contacto, nome: e.target.value })} disabled={demo} />
          </div>
          <div className="field grow">
            <label htmlFor="ct">Telefone ou WhatsApp</label>
            <input id="ct" className="input" type="tel" value={contacto.telefone} maxLength={40} onChange={(e) => setContacto({ ...contacto, telefone: e.target.value })} disabled={demo} />
          </div>
          <button className="btn" disabled={busy || demo}>Salvar contacto</button>
        </form>
      </section>

      {backend.migrarFotos && !demo && (
        <section className="card stack" aria-label="Fotos">
          <h3>Fotos</h3>
          <p className="small muted">Fotos enviadas antes desta versão ficam dentro dos dados da loja e tornam o cardápio pesado. Este botão passa-as para o armazenamento de imagens. Pode usar mais de uma vez: só mexe nas que ainda faltam.</p>
          <div>
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => void executa(async () => {
                const r = await backend.migrarFotos!(loja.slug);
                toast.show(r.migradas ? `${r.migradas} ${r.migradas === 1 ? "foto migrada" : "fotos migradas"}` : "Nenhuma foto por migrar");
              }, "")}
            >
              Migrar fotos para o armazenamento
            </button>
          </div>
        </section>
      )}

      <section className="card stack" aria-label="Notas internas">
        <h3>Notas internas</h3>
        <p className="small muted">Só você vê estas notas. O dono da loja nunca as lê.</p>
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            const t = nota;
            void executa(async () => { await backend.adicionarNota(loja.slug, t); setNota(""); }, "Nota adicionada");
          }}
        >
          <div className="field">
            <label htmlFor="nt">Nova nota</label>
            <textarea id="nt" className="textarea" value={nota} maxLength={2000} onChange={(e) => setNota(e.target.value)} placeholder="Ex.: pediu para ligar na segunda; paga por transferência." />
          </div>
          <div><button className="btn" disabled={busy || !nota.trim() || demo}>Adicionar nota</button></div>
        </form>
        {erroFicha ? <ErrorState title="Não foi possível carregar as notas e o histórico" hint={erroFicha} onRetry={() => void carregarFicha()} />
          : !ficha ? <Skeleton h={40} />
          : ficha.notas.length === 0 ? <p className="small muted">Sem notas.</p>
          : (
            <ul className="stack" style={{ listStyle: "none", padding: 0, margin: 0, gap: 8 }}>
              {ficha.notas.map((n) => (
                <li key={n.id} className="adm-nota stack" style={{ gap: 4 }}>
                  <span style={{ whiteSpace: "pre-wrap" }}>{n.texto}</span>
                  <span className="small muted">{n.autor ?? "—"} · {quando(n.criado_em, loja.moeda)}</span>
                </li>
              ))}
            </ul>
          )}
      </section>

      <section className="card stack" aria-label="Histórico">
        <h3>Histórico</h3>
        <p className="small muted">Quem mudou o quê. Não se altera nem se apaga.</p>
        {!ficha ? null : ficha.historico.length === 0 ? <p className="small muted">Sem alterações registadas.</p> : (
          <ul className="stack" style={{ listStyle: "none", padding: 0, margin: 0, gap: 6 }}>
            {ficha.historico.map((e) => (
              <li key={e.id} className="small">
                <span className="muted">{quando(e.criado_em, loja.moeda)} · {e.autor ?? "—"}</span><br />
                {descreveEvento(e, loja.moeda)}
              </li>
            ))}
          </ul>
        )}
      </section>
      {toast.node}
    </>
  );
}

/* ---------------------------------------------------------------- painel */

const lojaNoEndereco = () => decodeURIComponent(window.location.hash.slice(1));

type FiltroSit = "todas" | "ok" | "breve" | "atraso" | "sem" | "suspensa";
type Ordem = "vence" | "nome" | "recentes";

function Painel({ email, onSair, backend }: { email: string; onSair?: () => void; backend: Backend }) {
  const [lojas, setLojas] = useState<Loja[] | null>(null);
  const [erro, setErro] = useState("");
  const [nova, setNova] = useState(false);
  const [criada, setCriada] = useState<Criada | null>(null);
  const [reset, setReset] = useState<{ nome: string; senha: string } | null>(null);
  const [suspender, setSuspender] = useState<Loja | null>(null);
  const [limite, setLimite] = useState<Loja | null>(null);
  const [moedaDe, setMoedaDe] = useState<Loja | null>(null);
  const [escolhida, setEscolhida] = useState(lojaNoEndereco);
  const [fPlano, setFPlano] = useState<"todos" | PlanoId>("todos");
  const [fSit, setFSit] = useState<FiltroSit>("todas");
  const [ordem, setOrdem] = useState<Ordem>("vence");
  const [busca, setBusca] = useState("");
  const toast = useToast();
  const hoje = useMemo(() => hojeISO(), []);

  const carregar = useCallback(async () => {
    try {
      setLojas(await backend.listar());
      setErro("");
    } catch (e) {
      setErro((e as Error).message || "Não foi possível carregar as lojas");
    }
  }, [backend]);
  useEffect(() => void carregar(), [carregar]);

  useEffect(() => {
    const ler = () => setEscolhida(lojaNoEndereco());
    window.addEventListener("hashchange", ler);
    window.addEventListener("popstate", ler);
    return () => {
      window.removeEventListener("hashchange", ler);
      window.removeEventListener("popstate", ler);
    };
  }, []);

  const escolher = (slug: string) => {
    if (slug) window.location.hash = slug;
    else window.history.pushState(null, "", window.location.pathname + window.location.search);
    setEscolhida(slug);
    window.scrollTo(0, 0);
  };

  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const host = origin.replace(/^https?:\/\//, "");
  const copiar = (t: string) => navigator.clipboard?.writeText(t).then(() => toast.show("Copiado"));

  const mudarEstado = async (l: Loja, ativo: boolean) => {
    try {
      await backend.alternar(l.slug, ativo);
      setSuspender(null);
      await carregar();
    } catch (e) {
      toast.show((e as Error).message);
    }
  };

  const redefinir = async (l: Loja) => {
    if (!confirm(`Gerar uma nova senha temporária para o dono de “${l.nome}”? A senha atual deixa de funcionar.`)) return;
    try {
      setReset({ nome: l.nome, senha: await backend.redefinir!(l.slug) });
    } catch (e) {
      toast.show((e as Error).message);
    }
  };

  // A loja de demonstração aparece na lista mas não conta como cliente.
  const clientes = (lojas ?? []).filter((l) => l.slug !== "demo");
  const conta = {
    ativas: clientes.filter((l) => l.ativo).length,
    breve: clientes.filter((l) => situacao(l.assinatura_vence, hoje) === "breve").length,
    atraso: clientes.filter((l) => situacao(l.assinatura_vence, hoje) === "atraso").length,
    sem: clientes.filter((l) => situacao(l.assinatura_vence, hoje) === "sem").length,
  };

  const visiveis = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const lista = (lojas ?? []).filter((l) => {
      if (fPlano !== "todos" && l.plano !== fPlano) return false;
      if (fSit === "suspensa" ? l.ativo : fSit !== "todas" && situacao(l.assinatura_vence, hoje) !== fSit) return false;
      if (q && !`${l.nome} ${l.slug} ${l.donos.join(" ")} ${l.contacto_nome ?? ""}`.toLowerCase().includes(q)) return false;
      return true;
    });
    const dias = (l: Loja) => (l.assinatura_vence ? diasEntre(hoje, l.assinatura_vence) : Number.POSITIVE_INFINITY);
    return [...lista].sort((a, b) =>
      ordem === "nome" ? a.nome.localeCompare(b.nome)
        : ordem === "recentes" ? (b.criado_em || "").localeCompare(a.criado_em || "")
        : dias(a) === dias(b) ? a.nome.localeCompare(b.nome) : dias(a) - dias(b),
    );
  }, [lojas, fPlano, fSit, ordem, busca, hoje]);

  const loja = (lojas ?? []).find((l) => l.slug === escolhida) ?? null;

  const Contador = ({ f, n, rotulo, tom }: { f: FiltroSit; n: number; rotulo: string; tom?: string }) => (
    <button
      type="button"
      className="card stack"
      style={{ gap: 2, alignItems: "flex-start", textAlign: "left", cursor: "pointer", outline: fSit === f ? "2px solid var(--brand)" : undefined }}
      aria-pressed={fSit === f}
      onClick={() => setFSit(fSit === f ? "todas" : f)}
    >
      <span className="small muted">{rotulo}</span>
      <b className="adm-numero" style={{ color: tom }}>{n}</b>
    </button>
  );

  return (
    <>
      <div className="topbar adm-topo no-print">
        <div className="topbar-inner">
          <span className="logo" style={{ borderRadius: 11, width: 36, height: 36 }} aria-hidden="true"><Store size={20} /></span>
          <span className="brandname grow">Administração</span>
          <span className="row muted small" style={{ gap: 8 }}><UserRound size={16} aria-hidden="true" />{email}</span>
          {!backend.local && <BotaoSenha email={email} />}
          {onSair && <button className="btn sm" onClick={onSair}><LogOut className="icon" size={17} aria-hidden="true" />Sair</button>}
        </div>
      </div>
      <div className={`adm ${loja ? "com-loja" : "sem-loja"}`}>
        <aside className="adm-lado no-print">
          <button className="btn primary block" onClick={() => setNova(true)}><Plus className="icon" size={19} aria-hidden="true" />Nova loja</button>
          <button type="button" className={`adm-item adm-geral${loja ? "" : " on"}`} aria-current={loja ? undefined : "page"} onClick={() => escolher("")}>
            <LayoutGrid className="icon" size={17} aria-hidden="true" />Visão geral
          </button>
          {lojas && lojas.length > 0 && (
            <>
              <input id="fb" className="input" type="search" aria-label="Procurar" placeholder="Procurar loja ou e-mail" value={busca} onChange={(e) => setBusca(e.target.value)} />
              <div className="adm-filtros">
                <select id="fp" className="select" aria-label="Plano" value={fPlano} onChange={(e) => setFPlano(e.target.value as "todos" | PlanoId)}>
                  <option value="todos">Todos os planos</option>
                  {PLANO_IDS.map((id) => <option key={id} value={id}>{PLANOS[id].nome}</option>)}
                </select>
                <select id="fs" className="select" aria-label="Situação" value={fSit} onChange={(e) => setFSit(e.target.value as FiltroSit)}>
                  <option value="todas">Todas as situações</option>
                  <option value="ok">Em dia</option>
                  <option value="breve">Vencem em 7 dias</option>
                  <option value="atraso">Em atraso</option>
                  <option value="sem">Sem vencimento</option>
                  <option value="suspensa">Suspensas</option>
                </select>
                <select id="fo" className="select" aria-label="Ordenar por" value={ordem} onChange={(e) => setOrdem(e.target.value as Ordem)}>
                  <option value="vence">Por vencimento</option>
                  <option value="nome">Por nome</option>
                  <option value="recentes">Mais recentes primeiro</option>
                </select>
              </div>
              <ul className="adm-lista" aria-label="Lojas">
                {visiveis.map((l) => {
                  const sit = situacao(l.assinatura_vence, hoje);
                  return (
                    <li key={l.slug}>
                      <button type="button" className={`adm-item${loja?.slug === l.slug ? " on" : ""}`} aria-current={loja?.slug === l.slug ? "page" : undefined} aria-label={`Abrir a ficha de ${l.nome}`} onClick={() => escolher(l.slug)}>
                        <span className={`adm-ponto${l.ativo ? "" : " parada"}`} aria-hidden="true" />
                        <span className="adm-item-texto">
                          <b>{l.nome}</b>
                          <span className="small muted">/l/{l.slug}</span>
                          {!l.ativo && <span className="badge bad">Suspensa</span>}
                          {sit !== "sem" && <span className={`badge ${SIT_BADGE[sit]}`}>{textoVencimento(l.assinatura_vence, hoje)}</span>}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {visiveis.length === 0 && <p className="small muted">Nenhuma loja com estes filtros.</p>}
            </>
          )}
        </aside>

        <main className="adm-main">
          {backend.local && <div className="alert info small">Modo local (sem Supabase): as lojas ficam guardadas só neste navegador. Serve para experimentar; para uso real configure o Supabase (ver README).</div>}

          {erro ? (
            <div className="card"><ErrorState title="Não foi possível carregar as lojas" hint={erro === "Erro inesperado." ? "Verifique a internet e tente de novo." : erro} onRetry={() => void carregar()} /></div>
          ) : !lojas ? (
            <div className="card stack" aria-busy="true" aria-label="Carregando"><Skeleton h={22} w="30%" /><Skeleton h={48} /><Skeleton h={48} /><Skeleton h={48} /></div>
          ) : lojas.length === 0 ? (
            <div className="card"><EmptyState title="Ainda não há lojas." hint="Crie a primeira."><button className="btn primary" onClick={() => setNova(true)}><Plus className="icon" size={19} aria-hidden="true" />Nova loja</button></EmptyState></div>
          ) : !loja ? (
            <>
              <h1>Lojas</h1>
              <div className="adm-cartoes" role="group" aria-label="Resumo das assinaturas">
                <div className="card stack" style={{ gap: 2 }}><span className="small muted">Lojas ativas</span><b className="adm-numero">{conta.ativas}</b></div>
                <Contador f="breve" n={conta.breve} rotulo="Vencem em 7 dias" tom={conta.breve ? "var(--warn-fg)" : undefined} />
                <Contador f="atraso" n={conta.atraso} rotulo="Em atraso" tom={conta.atraso ? "var(--danger-fg)" : undefined} />
                <Contador f="sem" n={conta.sem} rotulo="Sem vencimento" />
              </div>
              <p className="muted">Escolha uma loja na lista para ver as informações.</p>
            </>
          ) : (
            <section className="stack adm-detalhe" aria-label={loja.nome} key={loja.slug}>
              <button type="button" className="btn sm ghost adm-voltar" onClick={() => escolher("")}><ArrowLeft className="icon" size={17} aria-hidden="true" />Todas as lojas</button>
              <header className="stack" style={{ gap: 6 }}>
                <div className="row wrap">
                  <h1>{loja.nome}</h1>
                  <span className={`badge ${loja.ativo ? "ok" : "bad"}`}>{loja.ativo ? <Check size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}{loja.ativo ? "Ativa" : "Suspensa"}</span>
                </div>
                <div><code>/l/{loja.slug}</code></div>
                <p className="small muted">
                  Criada em {loja.criado_em ? formatData(loja.criado_em.slice(0, 10), loja.moeda) : "—"}
                  {" · "}{backend.local ? "dono simulado" : loja.donos.length ? `Dono: ${loja.donos.join(", ")}` : "sem dono"}
                </p>
              </header>
              <div className="row wrap">
                <Link className="btn sm primary" href={`/l/${loja.slug}/dono`} target="_blank">Painel do dono<ExternalLink className="icon" size={15} aria-hidden="true" /></Link>
                <button className="btn sm" onClick={() => copiar(`${origin}/l/${loja.slug}`)}><Copy className="icon" size={15} aria-hidden="true" />Copiar link</button>
                {backend.redefinir && loja.donos.length > 0 && <button className="btn sm" onClick={() => redefinir(loja)}><KeyRound className="icon" size={15} aria-hidden="true" />Nova senha</button>}
                {loja.slug === "demo" ? null : loja.ativo
                  ? <button className="btn sm solid-danger adm-suspender" onClick={() => setSuspender(loja)}><Pause className="icon" size={15} aria-hidden="true" />Suspender</button>
                  : <button className="btn sm" onClick={() => mudarEstado(loja, true)}><Play className="icon" size={15} aria-hidden="true" />Reativar</button>}
              </div>

              <DadosCliente key={`${loja.slug}-dados`} plano={loja.plano} moeda={loja.moeda} onCopiar={copiar} />

              <dl className="adm-cartoes">
                <div className="card">
                  <dt>Plano</dt>
                  <dd>
                    <button className="btn sm ghost adm-plano" onClick={() => setLimite(loja)} aria-label={`Plano de ${loja.nome}: ${PLANOS[loja.plano]?.nome ?? loja.plano}. Alterar`} disabled={loja.slug === "demo"}>
                      {PLANOS[loja.plano]?.nome ?? loja.plano}{loja.slug !== "demo" && <Pencil className="icon" size={14} aria-hidden="true" />}
                    </button>
                  </dd>
                </div>
                <div className="card">
                  <dt>Moeda</dt>
                  <dd>
                    <button className="btn sm ghost adm-plano" onClick={() => setMoedaDe(loja)} aria-label={`Moeda de ${loja.nome}: ${NOME_MOEDA[loja.moeda]}. Alterar`} disabled={loja.slug === "demo"}>
                      {NOME_MOEDA[loja.moeda]}{loja.slug !== "demo" && <Pencil className="icon" size={14} aria-hidden="true" />}
                    </button>
                  </dd>
                </div>
                {temModuloEm(loja.modulos, "mesa") && (
                  <div className="card">
                    <dt>Uso</dt>
                    <dd className="small">
                      <div style={{ color: loja.mesas_usadas >= loja.limite_mesas ? "var(--warn-fg)" : undefined }}>Mesas <b>{loja.mesas_usadas}</b> / {loja.limite_mesas}</div>
                      <div style={{ color: loja.garcons_usados >= loja.limite_garcons ? "var(--warn-fg)" : undefined }}>Garçons <b>{loja.garcons_usados}</b> / {loja.limite_garcons}</div>
                    </dd>
                  </div>
                )}
                <div className="card"><dt>Assinou em</dt><dd>{formatData(loja.assinatura_inicio, loja.moeda)}</dd></div>
                <div className="card"><dt>Vence</dt><dd><Vencimento loja={loja} hoje={hoje} /></dd></div>
                <div className="card">
                  <dt>Valor</dt>
                  <dd>{formatValor(loja.assinatura_valor, loja.moeda)}{loja.assinatura_valor !== null && loja.assinatura_ciclo === "anual" && <div className="small muted">por ano</div>}</dd>
                </div>
              </dl>

              <FichaLoja loja={loja} backend={backend} hoje={hoje} onMudou={carregar} />
            </section>
          )}
        </main>
      </div>

      {nova && (
        <NovaLoja
          backend={backend}
          onCopiar={copiar}
          onClose={() => setNova(false)}
          onCriada={(c) => { setNova(false); setCriada(c); void carregar(); }}
        />
      )}

      {limite && (
        <PlanoLimites
          loja={limite}
          onClose={() => setLimite(null)}
          onSalvar={async (m) => {
            try {
              await backend.alterarPlano(limite.slug, m);
              setLimite(null);
              toast.show("Plano e limites atualizados");
              await carregar();
            } catch (e) {
              return (e as Error).message;
            }
          }}
        />
      )}

      {moedaDe && (
        <MudarMoeda
          loja={moedaDe}
          onClose={() => setMoedaDe(null)}
          onSalvar={async (m) => {
            try {
              await backend.alterarMoeda(moedaDe.slug, m);
              setMoedaDe(null);
              toast.show("Moeda alterada");
              await carregar();
            } catch (e) {
              return (e as Error).message;
            }
          }}
        />
      )}

      {suspender && (
        <Modal title={`Suspender “${suspender.nome}”?`} onClose={() => setSuspender(null)}>
          <p>Os clientes deixam de ver o cardápio e a equipe não consegue entrar. Os dados não são apagados: você pode reativar a loja quando quiser.</p>
          <div className="row">
            <button className="btn grow" onClick={() => setSuspender(null)}>Cancelar</button>
            <button className="btn solid-danger grow" onClick={() => mudarEstado(suspender, false)}>Suspender</button>
          </div>
        </Modal>
      )}

      {criada && (
        <Modal title="Loja criada" onClose={() => setCriada(null)}>
          <div className="stack" style={{ gap: 6 }}>
            <b style={{ fontFamily: "var(--font-display)", fontSize: "1.25rem" }}>{criada.nome}</b>
            <span className="small muted" style={{ fontWeight: 600 }}>Link da loja</span>
            <Copiavel valor={`${host}/l/${criada.slug}`} copia={`${origin}/l/${criada.slug}`} label="link da loja" onCopiar={copiar} />
          </div>
          <div className="stack" style={{ gap: 8 }}>
            <b>Acesso do dono</b>
            {criada.senhaTemporaria ? (
              <>
                <div>{criada.email}</div>
                <span className="small muted" style={{ fontWeight: 600 }}>Senha temporária</span>
                <Copiavel valor={criada.senhaTemporaria} label="senha temporária" onCopiar={copiar} />
                <div className="alert warn small"><b>Esta senha aparece só agora.</b> Envie ao dono por um canal seguro.</div>
              </>
            ) : criada.donoJaExistia ? (
              <div className="alert info small"><b>O e-mail já tinha conta e foi ligado a esta loja.</b> O dono entra com a senha que já usa.</div>
            ) : backend.local ? (
              <div className="alert info small">Modo local: abra o painel do dono e entre com qualquer e-mail e senha.</div>
            ) : (
              <div className="alert info small"><b>Sem dono ainda.</b> A loja foi criada sem e-mail de dono.</div>
            )}
          </div>
          <p className="muted small">Próximo passo: peça os dados ao cliente e preencha o perfil, as categorias e os produtos no painel do dono.</p>
          <DadosCliente plano={criada.plano} moeda={criada.moeda} onCopiar={copiar} />
          <div className="row">
            <Link className="btn grow" href={`/l/${criada.slug}/dono`} target="_blank">Painel do dono<ExternalLink className="icon" size={16} aria-hidden="true" /></Link>
            <button className="btn primary grow" onClick={() => setCriada(null)}>Concluir</button>
          </div>
        </Modal>
      )}

      {reset && (
        <Modal title="Nova senha temporária" onClose={() => setReset(null)}>
          <p>Nova senha temporária para o dono de <b>{reset.nome}</b>.</p>
          <Copiavel valor={reset.senha} label="senha temporária" onCopiar={copiar} />
          <div className="alert warn small"><b>Esta senha aparece só agora.</b> Envie ao dono por um canal seguro.</div>
          <button className="btn primary block" onClick={() => setReset(null)}>Concluir</button>
        </Modal>
      )}
      {toast.node}
    </>
  );
}

function Admin() {
  const [st, setSt] = useState<{ state: "loading" } | { state: "out" } | { state: "denied"; email: string } | { state: "ok"; email: string }>({ state: "loading" });

  const refresh = useCallback(async () => {
    const sb = getSupabase();
    if (!sb) return;
    const { data } = await sb.auth.getSession();
    const user = data.session?.user;
    if (!user) return setSt({ state: "out" });
    const { data: sa } = await sb.from("super_admins").select("user_id").eq("user_id", user.id).maybeSingle();
    setSt(sa ? { state: "ok", email: user.email ?? "" } : { state: "denied", email: user.email ?? "" });
  }, []);

  useEffect(() => {
    void refresh();
    const sub = getSupabase()?.auth.onAuthStateChange(() => void refresh());
    return () => sub?.data.subscription.unsubscribe();
  }, [refresh]);

  const sair = () => void getSupabase()?.auth.signOut({ scope: "local" });

  if (!REMOTE) return <Painel email="modo local" backend={localBackend} />;
  if (st.state === "loading") return null;
  if (st.state === "out") return <Login onDone={() => void refresh()} />;
  if (st.state === "denied") {
    return (
      <div className="screen-center">
        <div className="big-emoji">🔒</div>
        <h1 className="center">Sem acesso</h1>
        <p className="muted center">{st.email} não é administrador.</p>
        <button className="btn block" onClick={sair}>Sair</button>
      </div>
    );
  }
  return <Painel email={st.email} onSair={sair} backend={remoteBackend} />;
}

export default function Page() {
  return <ClientOnly><Admin /></ClientOnly>;
}
