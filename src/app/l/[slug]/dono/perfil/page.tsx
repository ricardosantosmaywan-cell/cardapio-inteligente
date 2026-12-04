"use client";
import Link from "next/link";
import { CSSProperties, useEffect, useRef, useState } from "react";
import { Camera } from "lucide-react";
import { mutate, useDB, useTick } from "@/lib/store";
import { Switch, useToast } from "@/components/ui";
import { useLoja } from "@/components/loja";
import { LinkCardapio } from "@/components/link-cardapio";
import { apagarFoto, salvarFoto } from "@/lib/fotos";
import { currencySymbol, money, parseMoney, toMoneyInput } from "@/lib/utils";
import { estadoLoja, horariosPadrao, NOMES_DIA, ORDEM_SEMANA } from "@/lib/horario";
import { corValida, formataTelefone, paisDoTelefone, temaDaCor, textoTempo, validaPerfil, type Pais } from "@/lib/perfil";
import type { DiaHorario, Perfil } from "@/lib/types";

/** O formulário usa texto nos campos de número; só vira número ao guardar. */
type Form = {
  logo?: string;
  cover?: string;
  color: string;
  address: string;
  whatsapp: string;
  closedNow: boolean;
  legalName: string;
  taxId: string;
  privacyEmail: string;
  hoursOn: boolean;
  hours: DiaHorario[];
  delivery: { enabled: boolean; min: string; max: string; free: boolean; fee: string; minOrder: string };
  pickup: { enabled: boolean; min: string; max: string };
};

const doPerfil = (e: Perfil): Form => ({
  logo: e.logo,
  cover: e.cover,
  color: e.color ?? "",
  address: e.address ?? "",
  whatsapp: e.whatsapp ? formataTelefone(e.whatsapp) : "",
  closedNow: !!e.closedNow,
  legalName: e.legalName ?? "",
  taxId: e.taxId ?? "",
  privacyEmail: e.privacyEmail ?? "",
  hoursOn: !!e.hours,
  hours: e.hours ? structuredClone(e.hours) : horariosPadrao(),
  delivery: {
    enabled: e.delivery?.enabled ?? false,
    min: String(e.delivery?.minMinutes ?? 30),
    max: String(e.delivery?.maxMinutes ?? 45),
    free: (e.delivery?.fee ?? 0) === 0,
    fee: e.delivery?.fee ? toMoneyInput(e.delivery.fee) : "",
    minOrder: e.delivery?.minOrder ? toMoneyInput(e.delivery.minOrder) : "",
  },
  pickup: { enabled: e.pickup?.enabled ?? false, min: String(e.pickup?.minMinutes ?? 20), max: String(e.pickup?.maxMinutes ?? 30) },
});

/** Converte o formulário no perfil que se guarda. Devolve texto de erro se algum número estiver mal escrito. */
function paraPerfil(f: Form, base: Perfil, comDelivery: boolean): Perfil | string {
  const perfil: Perfil = {
    ...base,
    logo: f.logo,
    cover: f.cover,
    color: f.color.trim() || undefined,
    address: f.address,
    legalName: f.legalName,
    taxId: f.taxId,
    privacyEmail: f.privacyEmail,
  };
  if (!comDelivery) return perfil; // sem delivery o resto do perfil fica como está
  perfil.whatsapp = f.whatsapp;
  perfil.closedNow = f.closedNow;
  perfil.hours = f.hoursOn ? f.hours : undefined;
  const taxa = f.delivery.free ? 0 : parseMoney(f.delivery.fee);
  const minimo = f.delivery.minOrder.trim() ? parseMoney(f.delivery.minOrder) : 0;
  if (!Number.isFinite(taxa)) return "Entrega: informe a taxa, por exemplo 2,50.";
  if (!Number.isFinite(minimo)) return "Entrega: informe o pedido mínimo, por exemplo 15,00.";
  perfil.delivery = { enabled: f.delivery.enabled, minMinutes: Number(f.delivery.min), maxMinutes: Number(f.delivery.max), fee: taxa, minOrder: minimo };
  perfil.pickup = { enabled: f.pickup.enabled, minMinutes: Number(f.pickup.min), maxMinutes: Number(f.pickup.max) };
  return perfil;
}

export default function PerfilDaLoja() {
  const db = useDB();
  const { slug, temModulo } = useLoja();
  const toast = useToast();
  const est = db.establishment;
  const pais: Pais = est.currency === "EUR" ? "PT" : "BR";
  const comDelivery = temModulo("whatsapp") || temModulo("delivery");

  const [f, setF] = useState<Form>(() => doPerfil(est));
  const [err, setErr] = useState("");
  const [enviando, setEnviando] = useState<"" | "logo" | "cover">("");
  useTick(30_000); // a faixa "Aberto até…" acompanha o relógio

  // Imagens enviadas nesta visita. As que não chegarem a ser guardadas apagam-se ao sair, para não ficarem sem uso.
  const subidas = useRef(new Set<string>());
  const guardadas = useRef<(string | undefined)[]>([]);
  guardadas.current = [est.logo, est.cover];
  useEffect(
    () => () => {
      for (const u of subidas.current) if (!guardadas.current.includes(u)) void apagarFoto(u);
    },
    [],
  );

  const trocarImagem = async (campo: "logo" | "cover", file: File) => {
    setErr("");
    setEnviando(campo);
    try {
      const url = await salvarFoto(slug, file, campo === "logo" ? { max: 256, formato: "png" } : { max: 1280 });
      const anterior = f[campo];
      if (anterior && subidas.current.has(anterior) && anterior !== est[campo]) void apagarFoto(anterior); // enviada antes e não guardada
      subidas.current.add(url);
      setF((x) => ({ ...x, [campo]: url }));
    } catch (e) {
      setErr((e as Error).message);
    }
    setEnviando("");
  };
  const tirarImagem = (campo: "logo" | "cover") => {
    const anterior = f[campo];
    if (anterior && subidas.current.has(anterior) && anterior !== est[campo]) void apagarFoto(anterior);
    setF({ ...f, [campo]: undefined });
  };

  const guardar = () => {
    setErr("");
    const base: Perfil = { logo: est.logo, cover: est.cover, color: est.color, address: est.address, legalName: est.legalName, taxId: est.taxId, privacyEmail: est.privacyEmail, whatsapp: est.whatsapp, hours: est.hours, closedNow: est.closedNow, delivery: est.delivery, pickup: est.pickup };
    const p = paraPerfil(f, base, comDelivery);
    if (typeof p === "string") return setErr(p);
    const r = validaPerfil(p, pais);
    if (!r.ok) return setErr(r.erro);
    const antigas = [est.logo, est.cover];
    mutate((d) => {
      // só se troca o perfil: o resto do estabelecimento (cozinha, balcão) fica como está
      const { name, currency, kitchen, balcao } = d.establishment;
      d.establishment = { name, currency, ...(kitchen && { kitchen }), ...(balcao && { balcao }), ...r.perfil };
    });
    // as imagens que o perfil tinha e foram trocadas ou removidas deixam de ser precisas
    for (const a of antigas) if (a && a !== r.perfil.logo && a !== r.perfil.cover) void apagarFoto(a);
    setF(doPerfil(r.perfil)); // mostra o telefone já formatado
    toast.show("Perfil salvo ✅");
  };

  const dia = (i: number, mudar: Partial<DiaHorario>) => setF((x) => ({ ...x, hours: x.hours.map((d, k) => (k === i ? { ...d, ...mudar } : d)) }));
  const faixa = (i: number, n: number, campo: "start" | "end", v: string) =>
    setF((x) => ({ ...x, hours: x.hours.map((d, k) => (k === i ? { ...d, slots: d.slots.map((s, j) => (j === n ? { ...s, [campo]: v } : s)) } : d)) }));
  const copiarParaTodos = (i: number) => setF((x) => ({ ...x, hours: x.hours.map(() => structuredClone(x.hours[i])) }));

  // depois de mudar a moeda da loja, o número guardado pode ter ficado do outro país
  const paisNumero = paisDoTelefone(est.whatsapp);
  const numeroDeOutroPais = comDelivery && paisNumero !== null && paisNumero !== pais;

  // pré-visualização: o que o cliente vê, com os valores do formulário
  const tema = corValida(f.color) ? temaDaCor(f.color) : null;
  const estado = estadoLoja({ currency: est.currency, hours: f.hoursOn ? f.hours : undefined, closedNow: f.closedNow });
  const taxaTxt = f.delivery.free ? "Grátis" : Number.isFinite(parseMoney(f.delivery.fee)) ? money(parseMoney(f.delivery.fee)) : "—";
  const estiloPrevia = (tema ? { "--brand": tema.brand, "--brand-ink": tema.ink, "--brand-soft": tema.soft, "--brand-strong": tema.strong, "--brand-deep": tema.deep } : {}) as CSSProperties;
  const mudou = JSON.stringify(f) !== JSON.stringify(doPerfil(est));

  return (
    <main className="shell">
      <div className="row between wrap">
        <h1>Perfil da loja</h1>
        <button className="btn primary" onClick={guardar} disabled={!!enviando || !mudou}>Salvar perfil</button>
      </div>
      <p className="muted small">Tudo o que preencher aqui aparece para os seus clientes: o logótipo, a cor, a morada, o horário e os tempos de entrega.</p>
      {err && <div className="alert bad" role="alert">{err}</div>}
      {numeroDeOutroPais && (
        <div className="alert warn" role="status">
          <b>O WhatsApp da loja ({formataTelefone(est.whatsapp)}) é {paisNumero === "BR" ? "do Brasil" : "de Portugal"}, mas a loja está {pais === "PT" ? "em Portugal" : "no Brasil"}.</b>{" "}
          Os pedidos dos clientes continuam a ir para esse número. <a href="#perfil-whatsapp">Trocar o número</a> e salvar o perfil.
        </div>
      )}

      {temModulo("whatsapp") && <LinkCardapio comAtalhoQr />}

      <section className="card stack" aria-label="Pré-visualização">
        <h2>Como o cliente vê</h2>
        <div style={{ ...estiloPrevia, border: "1px solid var(--line)", borderRadius: 16, overflow: "hidden", background: "var(--surface)" }}>
          <div style={{ height: 96, background: f.cover ? `center / cover url(${f.cover})` : "linear-gradient(135deg, var(--brand), var(--brand-deep))" }} aria-hidden="true" />
          <div className="stack" style={{ padding: 14, gap: 12 }}>
            <div className="row" style={{ gap: 12, marginTop: -40 }}>
              <span className={`logo xl${f.logo ? " img" : ""}`} style={{ border: "3px solid var(--surface)", background: f.logo ? "#fff" : "var(--brand)", color: "var(--brand-ink)" }} role="img" aria-label="Logotipo da loja">
                {f.logo ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={f.logo} alt="" /> : est.name.slice(0, 2).toUpperCase()}
              </span>
            </div>
            <div>
              <div className="bold" style={{ fontSize: "1.2rem" }}>{est.name}</div>
              <div className="small muted">{f.address.trim() || "A morada aparece aqui"}</div>
            </div>
            {comDelivery && (
              <div
                className="row wrap"
                style={{ gap: 14, padding: "10px 12px", border: "1px solid var(--line)", borderRadius: 12, background: "var(--surface-2)" }}
                aria-live="polite"
              >
                <span className="row" style={{ gap: 6 }}>
                  <span aria-hidden="true" style={{ width: 9, height: 9, borderRadius: "50%", background: estado.aberta ? "var(--success-fg)" : "var(--danger-fg)" }} />
                  <b style={{ fontSize: "0.9rem" }}>{estado.texto}</b>
                </span>
                {f.delivery.enabled && <span className="small"><b>{textoTempo(Number(f.delivery.min) || 0, Number(f.delivery.max) || 0)}</b> <span className="muted">Entrega</span></span>}
                {f.pickup.enabled && <span className="small"><b>{textoTempo(Number(f.pickup.min) || 0, Number(f.pickup.max) || 0)}</b> <span className="muted">Recolha</span></span>}
                {f.delivery.enabled && <span className="small"><b>{taxaTxt}</b> <span className="muted">Taxa</span></span>}
              </div>
            )}
            <div className="row" style={{ gap: 8 }}>
              <span className="btn primary sm" aria-hidden="true">Botão de exemplo</span>
              <span className="badge brand">Etiqueta</span>
            </div>
          </div>
        </div>
      </section>

      <section className="card stack" aria-label="Identidade">
        <h2>Identidade</h2>
        <div className="row wrap" style={{ alignItems: "flex-start", gap: 20 }}>
          <div className="stack" style={{ gap: 8, minWidth: 160 }}>
            <b className="small">Logótipo</b>
            <span className={`logo xl${f.logo ? " img" : ""}`} role="img" aria-label="Logotipo atual">
              {f.logo ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={f.logo} alt="" /> : est.name.slice(0, 2).toUpperCase()}
            </span>
            <label className="btn sm" style={{ cursor: "pointer" }}>
              <Camera className="icon" size={16} aria-hidden="true" /> {enviando === "logo" ? "Enviando…" : "Enviar logótipo"}
              <input id="perfil-logo" type="file" accept="image/*" hidden disabled={!!enviando} onChange={(e) => { const x = e.target.files?.[0]; e.target.value = ""; if (x) void trocarImagem("logo", x); }} />
            </label>
            {f.logo && <button className="btn sm ghost" onClick={() => tirarImagem("logo")} disabled={!!enviando}>Remover logótipo</button>}
          </div>
          <div className="stack grow" style={{ gap: 8, minWidth: 220 }}>
            <b className="small">Foto de capa</b>
            {f.cover && /* eslint-disable-next-line @next/next/no-img-element */ <img src={f.cover} alt="" style={{ width: "100%", maxHeight: 120, objectFit: "cover", borderRadius: 12 }} />}
            <div className="row wrap" style={{ gap: 8 }}>
              <label className="btn sm" style={{ cursor: "pointer" }}>
                <Camera className="icon" size={16} aria-hidden="true" /> {enviando === "cover" ? "Enviando…" : "Enviar capa"}
                <input id="perfil-capa" type="file" accept="image/*" hidden disabled={!!enviando} onChange={(e) => { const x = e.target.files?.[0]; e.target.value = ""; if (x) void trocarImagem("cover", x); }} />
              </label>
              {f.cover && <button className="btn sm ghost" onClick={() => tirarImagem("cover")} disabled={!!enviando}>Remover capa</button>}
            </div>
          </div>
        </div>

        <div className="field">
          <label htmlFor="perfil-cor">Cor principal</label>
          <div className="row" style={{ gap: 10 }}>
            <input aria-label="Escolher a cor" type="color" value={corValida(f.color) ? f.color : "#e01c2b"} onChange={(e) => setF({ ...f, color: e.target.value })} style={{ width: 52, height: 44, padding: 2 }} />
            <input id="perfil-cor" className="input" style={{ maxWidth: 140 }} placeholder="#e01c2b" value={f.color} maxLength={7} onChange={(e) => setF({ ...f, color: e.target.value })} />
            {f.color && <button className="btn sm ghost" onClick={() => setF({ ...f, color: "" })}>Usar a cor padrão</button>}
          </div>
          {f.color && !corValida(f.color) && <span className="error-text">Use o formato #c8472b.</span>}
          {tema?.aviso && <div className="alert warn small">{tema.aviso}</div>}
          <span className="hint">Aplica-se aos botões, etiquetas e menus da sua loja, para o cliente, o garçom e o dono.</span>
        </div>

        <div className="field">
          <label htmlFor="perfil-morada">Morada</label>
          <input id="perfil-morada" className="input" value={f.address} maxLength={160} placeholder="Rua Exemplo, 10, Lisboa" onChange={(e) => setF({ ...f, address: e.target.value })} />
        </div>

        {comDelivery && (
          <div className="field">
            <label htmlFor="perfil-whatsapp">WhatsApp da loja</label>
            <input id="perfil-whatsapp" className="input" type="tel" inputMode="tel" value={f.whatsapp} placeholder={pais === "PT" ? "912 345 678" : "(11) 91234-5678"} onChange={(e) => setF({ ...f, whatsapp: e.target.value })} />
            <span className="hint">{pais === "PT" ? "Telemóvel de Portugal." : "DDD e número do Brasil."} É para onde chegam os pedidos dos clientes.</span>
          </div>
        )}
      </section>

      <section className="card stack" aria-label="Privacidade e termos">
        <h2>Privacidade e termos</h2>
        <p className="muted small">Aparecem na política de privacidade e nos termos da sua loja, junto com a morada. Quem abrir o cardápio pode ler.</p>
        <div className="field">
          <label htmlFor="perfil-nome-legal">Nome legal (pessoa ou empresa)</label>
          <input id="perfil-nome-legal" className="input" value={f.legalName} maxLength={120} placeholder="Ex.: Sabores do Zé, Lda." onChange={(e) => setF({ ...f, legalName: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="perfil-nif">{pais === "PT" ? "NIF" : "CNPJ ou CPF"}</label>
          <input id="perfil-nif" className="input" value={f.taxId} maxLength={30} onChange={(e) => setF({ ...f, taxId: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor="perfil-email-privacidade">E-mail para assuntos de privacidade</label>
          <input id="perfil-email-privacidade" className="input" type="email" value={f.privacyEmail} maxLength={120} onChange={(e) => setF({ ...f, privacyEmail: e.target.value })} />
        </div>
        <div className="row wrap">
          <Link className="btn sm" href={`/l/${slug}/privacidade`} target="_blank">Ver a política de privacidade</Link>
          <Link className="btn sm" href={`/l/${slug}/termos`} target="_blank">Ver os termos</Link>
        </div>
      </section>

      {comDelivery && (
        <section className="card stack" aria-label="Funcionamento">
          <h2>Funcionamento</h2>
          <Switch label="Fechar agora" checked={f.closedNow} onChange={(v) => setF({ ...f, closedNow: v })} stateText={f.closedNow ? "A loja aparece fechada, mesmo dentro do horário." : undefined} />
          <Switch label="Definir horário de funcionamento" checked={f.hoursOn} onChange={(v) => setF({ ...f, hoursOn: v })} />
          {f.hoursOn ? (
            <div className="stack" style={{ gap: 10 }}>
              {ORDEM_SEMANA.map((i) => {
                const d = f.hours[i];
                return (
                  <div key={i} className="row wrap" style={{ gap: 10, alignItems: "center", borderBottom: "1px solid var(--line)", paddingBottom: 10 }}>
                    <div style={{ minWidth: 150 }}><Switch label={NOMES_DIA[i]} checked={d.open} onChange={(v) => dia(i, { open: v, slots: v && !d.slots.length ? [{ start: "11:00", end: "23:00" }] : d.slots })} /></div>
                    {d.open ? (
                      <>
                        {d.slots.map((s, n) => (
                          <span key={n} className="row" style={{ gap: 6 }}>
                            <input aria-label={`${NOMES_DIA[i]}: abre${n ? " (2.ª faixa)" : ""}`} className="input" type="time" style={{ width: 118 }} value={s.start} onChange={(e) => faixa(i, n, "start", e.target.value)} />
                            <span className="muted">às</span>
                            <input aria-label={`${NOMES_DIA[i]}: fecha${n ? " (2.ª faixa)" : ""}`} className="input" type="time" style={{ width: 118 }} value={s.end} onChange={(e) => faixa(i, n, "end", e.target.value)} />
                          </span>
                        ))}
                        {d.slots.length < 2
                          ? <button className="btn sm ghost" onClick={() => dia(i, { slots: [...d.slots, { start: "19:00", end: "23:00" }] })}>+ Intervalo</button>
                          : <button className="btn sm ghost" onClick={() => dia(i, { slots: d.slots.slice(0, 1) })}>Tirar intervalo</button>}
                      </>
                    ) : <span className="muted small">Fechado</span>}
                    <button className="btn sm ghost" onClick={() => copiarParaTodos(i)} aria-label={`Copiar o horário de ${NOMES_DIA[i]} para todos os dias`}>Copiar para todos</button>
                  </div>
                );
              })}
              <span className="hint">Para fechar depois da meia-noite, ponha a hora de fecho mais cedo que a de abertura (por exemplo, das 18:00 às 02:00).</span>
            </div>
          ) : <p className="muted small">Sem horário definido, a loja não mostra se está aberta ou fechada.</p>}
        </section>
      )}

      {comDelivery && (
        <section className="card stack" aria-label="Entrega e recolha">
          <h2>Entrega e recolha</h2>
          <Switch label="Entrega ao domicílio" checked={f.delivery.enabled} onChange={(v) => setF({ ...f, delivery: { ...f.delivery, enabled: v } })} />
          {f.delivery.enabled && (
            <div className="stack" style={{ gap: 12 }}>
              <div className="row wrap" style={{ alignItems: "flex-end" }}>
                <div className="field"><label htmlFor="ent-min">Tempo (mín.)</label><input id="ent-min" className="input" type="number" min={1} max={240} style={{ width: 110 }} value={f.delivery.min} onChange={(e) => setF({ ...f, delivery: { ...f.delivery, min: e.target.value } })} /></div>
                <div className="field"><label htmlFor="ent-max">Tempo (máx.)</label><input id="ent-max" className="input" type="number" min={1} max={240} style={{ width: 110 }} value={f.delivery.max} onChange={(e) => setF({ ...f, delivery: { ...f.delivery, max: e.target.value } })} /></div>
                <span className="muted small">minutos</span>
              </div>
              <Switch label="Taxa de entrega grátis" checked={f.delivery.free} onChange={(v) => setF({ ...f, delivery: { ...f.delivery, free: v } })} />
              {!f.delivery.free && (
                <div className="field" style={{ maxWidth: 220 }}>
                  <label htmlFor="ent-taxa">Taxa de entrega ({currencySymbol()})</label>
                  <input id="ent-taxa" className="input" inputMode="decimal" placeholder="2,50" value={f.delivery.fee} onChange={(e) => setF({ ...f, delivery: { ...f.delivery, fee: e.target.value } })} />
                </div>
              )}
              <div className="field" style={{ maxWidth: 220 }}>
                <label htmlFor="ent-minimo">Pedido mínimo ({currencySymbol()})</label>
                <input id="ent-minimo" className="input" inputMode="decimal" placeholder="0,00" value={f.delivery.minOrder} onChange={(e) => setF({ ...f, delivery: { ...f.delivery, minOrder: e.target.value } })} />
                <span className="hint">Vazio: sem pedido mínimo.</span>
              </div>
            </div>
          )}
          <Switch label="Recolha no local" checked={f.pickup.enabled} onChange={(v) => setF({ ...f, pickup: { ...f.pickup, enabled: v } })} />
          {f.pickup.enabled && (
            <div className="row wrap" style={{ alignItems: "flex-end" }}>
              <div className="field"><label htmlFor="rec-min">Tempo (mín.)</label><input id="rec-min" className="input" type="number" min={1} max={240} style={{ width: 110 }} value={f.pickup.min} onChange={(e) => setF({ ...f, pickup: { ...f.pickup, min: e.target.value } })} /></div>
              <div className="field"><label htmlFor="rec-max">Tempo (máx.)</label><input id="rec-max" className="input" type="number" min={1} max={240} style={{ width: 110 }} value={f.pickup.max} onChange={(e) => setF({ ...f, pickup: { ...f.pickup, max: e.target.value } })} /></div>
              <span className="muted small">minutos</span>
            </div>
          )}
          <p className="muted small">Zonas de entrega com taxa por bairro chegam com o Plano 2.</p>
        </section>
      )}

      <div className="row wrap">
        <button className="btn primary" onClick={guardar} disabled={!!enviando || !mudou}>Salvar perfil</button>
        {mudou && <span className="muted small">Há alterações por salvar.</span>}
      </div>
      {toast.node}
    </main>
  );
}
