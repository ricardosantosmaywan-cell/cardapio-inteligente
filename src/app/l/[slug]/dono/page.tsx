"use client";
import { useState } from "react";
import { Plus, X, Check, Camera, ChevronUp, ChevronDown, ImageUp, Star } from "lucide-react";
import { mutate, useDB } from "@/lib/store";
import { EmptyState, Modal, ProductThumb, Thumb, useToast } from "@/components/ui";
import { currencySymbol, kitchenCfg, money, parseMoney, toMoneyInput, uid } from "@/lib/utils";
import { apagarFoto, applyPhotoMap, countToMigrate, migratePhotos, salvarFoto } from "@/lib/fotos";
import { REMOTE } from "@/lib/supabase";
import { useLoja } from "@/components/loja";
import { ALERGENOS, copiaGrupos, resumoGrupo, validaGrupos } from "@/lib/opcoes";
import { balcaoLigado } from "@/lib/balcao";
import type { Category, GrupoOpcoes, Product } from "@/lib/types";

/** No formulário os números são texto (o dono escreve "1,50"); só viram números ao guardar. */
type OpcaoDraft = { id: string; name: string; price: string };
type GrupoDraft = { id: string; name: string; min: string; max: string; options: OpcaoDraft[] };

/** `fotoOriginal`: a foto que o produto já tinha ao abrir. Serve para apagar do armazenamento a que for trocada ou descartada. */
type Draft = {
  id?: string; name: string; description: string; price: string; categoryId: string; emoji: string; photo?: string; fotoOriginal?: string; available: boolean;
  featured: boolean; allergens: string[]; allergenNote: string; grupos: GrupoDraft[]; skipKitchen?: boolean;
};

const paraDraft = (gs?: GrupoOpcoes[]): GrupoDraft[] =>
  (gs ?? []).map((g) => ({
    id: g.id, name: g.name, min: String(g.min), max: g.max === undefined ? "" : String(g.max),
    options: g.options.map((o) => ({ id: o.id, name: o.name, price: o.price ? toMoneyInput(o.price) : "" })),
  }));

/** Converte os grupos do formulário nos grupos que se guardam. Devolve texto de erro se algo estiver mal escrito. */
function deDraft(gs: GrupoDraft[]): GrupoOpcoes[] | string {
  const out: GrupoOpcoes[] = [];
  for (const g of gs) {
    const options = [];
    for (const o of g.options) {
      const price = o.price.trim() === "" ? 0 : parseMoney(o.price);
      if (!Number.isFinite(price)) return `${g.name.trim() || "Grupo sem nome"} · ${o.name.trim() || "opção sem nome"}: preço inválido. Use por exemplo 1,00.`;
      options.push({ id: o.id, name: o.name.trim(), price });
    }
    const min = g.min.trim() === "" ? 0 : Number(g.min);
    const max = g.max.trim() === "" ? undefined : Number(g.max);
    out.push({ id: g.id, name: g.name.trim(), min, ...(max === undefined ? {} : { max }), options });
  }
  return out;
}

/** Categorias dos menus. Com a cozinha ligada vêm separadas, para quem regista saber onde pôr cada produto. */
function OpcoesCategorias({ cats, cozinha, balcao }: { cats: Category[]; cozinha: boolean; balcao: boolean }) {
  const opcoes = (l: Category[]) => l.map((c) => <option key={c.id} value={c.id}>{c.name}</option>);
  if (!cozinha) return <>{opcoes(cats)}</>;
  const grupos = [
    { titulo: "Vão para a cozinha", lista: cats.filter((c) => !c.skipKitchen) },
    { titulo: balcao ? "Balcão (não vão para a cozinha)" : "Não vão para a cozinha", lista: cats.filter((c) => c.skipKitchen) },
  ];
  return <>{grupos.filter((g) => g.lista.length > 0).map((g) => <optgroup key={g.titulo} label={g.titulo}>{opcoes(g.lista)}</optgroup>)}</>;
}

export default function Produtos() {
  const db = useDB();
  const { slug } = useLoja();
  const toast = useToast();
  const pais = db.establishment.currency === "EUR" ? "PT" : "BR";
  const [enviando, setEnviando] = useState(false);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [err, setErr] = useState("");
  const [copiarDe, setCopiarDe] = useState("");
  const [migra, setMigra] = useState<{ done: number; total: number } | null>(null);
  const porMigrar = REMOTE ? countToMigrate(db) : 0;

  const moverFotos = async () => {
    setMigra({ done: 0, total: porMigrar });
    try {
      const r = await migratePhotos(db, slug, (m) => mutate((d) => applyPhotoMap(d, m)), (done, total) => setMigra({ done, total }));
      const kb = (n: number) => Math.round(n / 1024);
      toast.show(`${r.moved} foto(s) no armazenamento. Dados da loja: ${kb(r.bytesBefore)} KB → ${kb(r.bytesAfter)} KB`);
    } catch (e) {
      toast.show(`Nada foi alterado. ${(e as Error).message}`);
    }
    setMigra(null);
  };

  const cats = [...db.categories].sort((a, b) => a.order - b.order);
  const cozinhaOn = kitchenCfg(db).enabled;
  const list = db.products.filter(
    (p) => (!cat || p.categoryId === cat) && p.name.toLowerCase().includes(q.toLowerCase()),
  );

  const openNew = () => {
    setErr("");
    setCopiarDe("");
    setDraft({ name: "", description: "", price: "", categoryId: cats[0]?.id ?? "", emoji: "🍽️", available: true, featured: false, allergens: [], allergenNote: "", grupos: [] });
  };
  const openEdit = (p: Product) => {
    setErr("");
    setCopiarDe("");
    setDraft({
      id: p.id, name: p.name, description: p.description, price: toMoneyInput(p.price), categoryId: p.categoryId, emoji: p.emoji,
      photo: p.photo, fotoOriginal: p.photo, available: p.available,
      featured: !!p.featured, allergens: p.allergens ?? [], allergenNote: p.allergenNote ?? "", grupos: paraDraft(p.optionGroups), skipKitchen: p.skipKitchen,
    });
  };

  /** Foto enviada nesta janela e ainda não guardada: se for trocada ou descartada, não fica sem uso no armazenamento. */
  const foiEnviadaAgora = (d: Draft) => !!d.photo && d.photo !== d.fotoOriginal;

  const trocarFoto = async (f: File) => {
    if (!draft) return;
    setErr("");
    setEnviando(true);
    try {
      const url = await salvarFoto(slug, f);
      if (foiEnviadaAgora(draft)) void apagarFoto(draft.photo);
      setDraft((d) => d && { ...d, photo: url });
    } catch (e) {
      setErr((e as Error).message);
    }
    setEnviando(false);
  };

  const tirarFoto = () => {
    if (!draft) return;
    if (foiEnviadaAgora(draft)) void apagarFoto(draft.photo);
    setDraft({ ...draft, photo: undefined });
  };

  const fechar = () => {
    if (draft && foiEnviadaAgora(draft)) void apagarFoto(draft.photo);
    setDraft(null);
  };

  /* ---------- grupos de opções ---------- */
  const mudaGrupos = (f: (gs: GrupoDraft[]) => GrupoDraft[]) => setDraft((d) => d && { ...d, grupos: f(d.grupos) });
  const mudaGrupo = (i: number, p: Partial<GrupoDraft>) => mudaGrupos((gs) => gs.map((g, k) => (k === i ? { ...g, ...p } : g)));
  const mudaOpcao = (i: number, j: number, p: Partial<OpcaoDraft>) =>
    mudaGrupos((gs) => gs.map((g, k) => (k === i ? { ...g, options: g.options.map((o, n) => (n === j ? { ...o, ...p } : o)) } : g)));
  const novoGrupo = () => mudaGrupos((gs) => [...gs, { id: uid("g"), name: "", min: "0", max: "", options: [{ id: uid("op"), name: "", price: "" }] }]);
  const mover = (i: number, d: -1 | 1) =>
    mudaGrupos((gs) => {
      const k = i + d;
      if (k < 0 || k >= gs.length) return gs;
      const c = [...gs];
      [c[i], c[k]] = [c[k], c[i]];
      return c;
    });
  const copiarGrupos = () => {
    const origem = db.products.find((p) => p.id === copiarDe);
    if (!origem?.optionGroups?.length) return;
    const copia = copiaGrupos(origem.optionGroups, uid);
    mudaGrupos((gs) => [...gs, ...paraDraft(copia)]);
    setCopiarDe("");
    toast.show(`Grupos copiados de “${origem.name}”`);
  };
  const comGrupos = db.products.filter((p) => p.id !== draft?.id && p.optionGroups?.length);

  const save = () => {
    if (!draft) return;
    const price = parseMoney(draft.price);
    if (!draft.name.trim()) return setErr("Informe o nome do produto.");
    if (!Number.isFinite(price) || price < 0) return setErr("Informe um preço válido, por exemplo 12,50.");
    if (!draft.categoryId) return setErr("Crie primeiro uma categoria.");
    const grupos = deDraft(draft.grupos);
    if (typeof grupos === "string") return setErr(grupos);
    const erroGrupos = validaGrupos(grupos);
    if (erroGrupos) return setErr(erroGrupos);
    mutate((d) => {
      const data = {
        name: draft.name.trim(), description: draft.description.trim(), price, categoryId: draft.categoryId,
        emoji: draft.emoji || "🍽️", photo: draft.photo, available: draft.available,
        featured: draft.featured || undefined,
        allergens: draft.allergens.length ? ALERGENOS.filter((a) => draft.allergens.includes(a.id)).map((a) => a.id) : undefined,
        allergenNote: draft.allergenNote.trim() || undefined,
        optionGroups: grupos.length ? grupos : undefined,
        skipKitchen: draft.skipKitchen,
      };
      if (draft.id) Object.assign(d.products.find((p) => p.id === draft.id)!, data);
      else d.products.push({ id: uid("p"), ...data });
    });
    // a foto que o produto tinha e foi trocada ou removida deixa de ser precisa
    if (draft.fotoOriginal && draft.fotoOriginal !== draft.photo) void apagarFoto(draft.fotoOriginal);
    setDraft(null);
    toast.show("Produto salvo ✅");
  };

  return (
    <main className="shell">
      <div className="row between wrap">
        <h1>Produtos</h1>
        <button className="btn primary" onClick={openNew}><Plus className="icon" size={18} aria-hidden="true" /> Novo produto</button>
      </div>
      {porMigrar > 0 && (
        <div className="notice warn" role="status">
          <span className="ic"><ImageUp size={24} aria-hidden="true" /></span>
          <div className="body">
            <b>{porMigrar} {porMigrar === 1 ? "foto está guardada" : "fotos estão guardadas"} dentro dos dados da loja</b>
            <span>Isto deixa o cardápio pesado. Mova-as para o armazenamento: nenhuma foto se perde e, se algo falhar, nada é alterado.</span>
          </div>
          <button className="btn primary" onClick={() => void moverFotos()} disabled={!!migra}>
            {migra ? `A mover… ${migra.done}/${migra.total}` : "Mover fotos para o armazenamento"}
          </button>
        </div>
      )}
      <div className="row wrap">
        <input className="input grow" style={{ minWidth: 200 }} placeholder="Pesquisar produto…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Pesquisar produto" />
        <select className="select" style={{ width: 220 }} value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Filtrar por categoria">
          <option value="">Todas as categorias</option>
          <OpcoesCategorias cats={cats} cozinha={cozinhaOn} balcao={balcaoLigado(db)} />
        </select>
      </div>

      <div className="card table-scroll">
        <table className="data">
          <thead><tr><th></th><th>Produto</th><th>Categoria</th><th>Preço</th><th>Estado</th><th></th></tr></thead>
          <tbody>
            {list.map((p) => (
              <tr key={p.id}>
                <td className="cel-foto" data-label=""><ProductThumb p={p} /></td>
                <td className="cel-nome" data-label="">
                  <div className="bold">{p.name}</div>
                  <div className="small muted">{p.description}</div>
                  {(p.featured || p.optionGroups?.length || p.allergens?.length || p.allergenNote || (cozinhaOn && p.skipKitchen !== undefined)) && (
                    <div className="row wrap" style={{ gap: 6, marginTop: 4 }}>
                      {cozinhaOn && p.skipKitchen !== undefined && <span className="badge">{p.skipKitchen ? "Não passa pela cozinha" : "Passa pela cozinha"}</span>}
                      {p.featured && <span className="badge brand"><Star className="icon" size={13} aria-hidden="true" /> Mais pedidos</span>}
                      {!!p.optionGroups?.length && <span className="badge">{p.optionGroups.length} {p.optionGroups.length === 1 ? "grupo de opções" : "grupos de opções"}</span>}
                      {(!!p.allergens?.length || !!p.allergenNote) && <span className="badge info">Alergénios</span>}
                    </div>
                  )}
                </td>
                <td data-label="Categoria">{db.categories.find((c) => c.id === p.categoryId)?.name}</td>
                <td className="bold" data-label="Preço">{money(p.price)}</td>
                <td data-label="Estado"><span className={`badge ${p.available ? "ok" : "bad"}`}>{p.available ? <><Check className="icon" size={14} aria-hidden="true" /> Disponível</> : <><X className="icon" size={14} aria-hidden="true" /> Esgotado</>}</span></td>
                <td className="right" data-label="">
                  <button className="btn sm" onClick={() => openEdit(p)}>Editar</button>{" "}
                  <button className="btn sm danger" aria-label={`Remover ${p.name}`} onClick={() => { if (!confirm(`Remover “${p.name}”?`)) return; mutate((d) => { d.products = d.products.filter((x) => x.id !== p.id); }); void apagarFoto(p.photo); }}><X className="icon" size={18} aria-hidden="true" /></button>
                </td>
              </tr>
            ))}
            {list.length === 0 && <tr><td colSpan={6}><EmptyState title={db.products.length === 0 ? "Ainda não há produtos" : "Nenhum produto encontrado"} hint={db.products.length === 0 ? "Cadastre o primeiro produto para ele aparecer no cardápio do cliente." : "Tente outra busca ou outra categoria."}>{db.products.length === 0 && <button className="btn primary" onClick={openNew}><Plus className="icon" size={18} aria-hidden="true" />Novo produto</button>}</EmptyState></td></tr>}
          </tbody>
        </table>
      </div>

      {draft && (
        <Modal title={draft.id ? "Editar produto" : "Novo produto"} onClose={fechar} largo>
          <div className="row">
            <Thumb large emoji={draft.emoji} photo={draft.photo} />
            <div className="stack grow" style={{ gap: 8 }}>
              <label className="btn" style={{ cursor: "pointer" }} aria-disabled={enviando}>
                <Camera className="icon" size={18} aria-hidden="true" /> {enviando ? "Enviando…" : "Enviar foto"}
                <input type="file" accept="image/*" hidden disabled={enviando} onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = ""; // permite escolher a mesma foto outra vez
                  if (f) void trocarFoto(f);
                }} />
              </label>
              {draft.photo && <button className="btn sm ghost" onClick={tirarFoto} disabled={enviando}>Remover foto</button>}
              <div className="field">
                <label htmlFor="em">Ícone (sem foto)</label>
                <input id="em" className="input" value={draft.emoji} maxLength={4} onChange={(e) => setDraft({ ...draft, emoji: e.target.value })} />
              </div>
            </div>
          </div>
          <div className="field"><label htmlFor="pn">Nome</label><input id="pn" className="input" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></div>
          <div className="field"><label htmlFor="pd">Descrição</label><textarea id="pd" className="textarea" value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></div>
          <div className="row">
            <div className="field grow"><label htmlFor="pp">Preço ({currencySymbol()})</label><input id="pp" className="input" inputMode="decimal" placeholder="12,50" value={draft.price} onChange={(e) => setDraft({ ...draft, price: e.target.value })} /></div>
            <div className="field grow"><label htmlFor="pc">Categoria</label>
              <select id="pc" className="select" value={draft.categoryId} onChange={(e) => setDraft({ ...draft, categoryId: e.target.value })}>
                <OpcoesCategorias cats={cats} cozinha={cozinhaOn} balcao={balcaoLigado(db)} />
              </select>
            </div>
          </div>
          {cozinhaOn && (
            <div className="field">
              <label htmlFor="pcz">Cozinha</label>
              <select
                id="pcz"
                className="select"
                value={draft.skipKitchen === undefined ? "" : draft.skipKitchen ? "nao" : "sim"}
                onChange={(e) => setDraft({ ...draft, skipKitchen: e.target.value === "" ? undefined : e.target.value === "nao" })}
              >
                <option value="">Como a categoria ({db.categories.find((c) => c.id === draft.categoryId)?.skipKitchen ? "não passa" : "passa"})</option>
                <option value="nao">Não passa: já está pronto</option>
                <option value="sim">Passa: é feito na cozinha</option>
              </select>
              <span className="hint">O que não passa pela cozinha pode vender-se ao balcão.</span>
            </div>
          )}
          <label className="row"><input type="checkbox" checked={draft.available} onChange={(e) => setDraft({ ...draft, available: e.target.checked })} /> Disponível hoje</label>
          <label className="row"><input type="checkbox" checked={draft.featured} onChange={(e) => setDraft({ ...draft, featured: e.target.checked })} /> Mais pedidos (aparece em destaque no cardápio)</label>

          <fieldset className="stack" style={{ border: "1px solid var(--line)", borderRadius: 12, padding: 14, margin: 0 }}>
            <legend style={{ padding: "0 6px", fontWeight: 600 }}>{pais === "PT" ? "Alergénios" : "Alerta de alérgenos"}</legend>
            {pais === "PT" && (
              <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 6 }}>
                {ALERGENOS.map((a) => (
                  <label key={a.id} className="row" style={{ gap: 8 }}>
                    <input
                      type="checkbox"
                      checked={draft.allergens.includes(a.id)}
                      onChange={(e) => setDraft({ ...draft, allergens: e.target.checked ? [...draft.allergens, a.id] : draft.allergens.filter((x) => x !== a.id) })}
                    />
                    {a.nome}
                  </label>
                ))}
              </div>
            )}
            <div className="field">
              <label htmlFor="pal">{pais === "PT" ? "Nota (opcional)" : "O que o cliente deve saber"}</label>
              <input id="pal" className="input" maxLength={200} value={draft.allergenNote} placeholder={pais === "PT" ? "Pode conter vestígios de frutos de casca rija" : "Contém glúten e leite"} onChange={(e) => setDraft({ ...draft, allergenNote: e.target.value })} />
              <span className="hint">Aparece para o cliente junto ao produto. A informação é da sua responsabilidade.</span>
            </div>
          </fieldset>

          <section className="stack" aria-label="Opções do produto">
            <div className="row between wrap">
              <div><b>Opções do produto</b><div className="small muted">Por exemplo: ponto da carne, extras com preço, ingredientes a retirar.</div></div>
              <button type="button" className="btn sm" onClick={novoGrupo}><Plus className="icon" size={16} aria-hidden="true" /> Novo grupo</button>
            </div>
            {comGrupos.length > 0 && (
              <div className="row wrap" style={{ gap: 8 }}>
                <select className="select" style={{ width: 240 }} aria-label="Copiar grupos de outro produto" value={copiarDe} onChange={(e) => setCopiarDe(e.target.value)}>
                  <option value="">Copiar grupos de outro produto…</option>
                  {comGrupos.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <button type="button" className="btn sm" disabled={!copiarDe} onClick={copiarGrupos}>Copiar</button>
              </div>
            )}
            {draft.grupos.map((g, i) => {
              const min = g.min.trim() === "" ? 0 : Number(g.min);
              const max = g.max.trim() === "" ? undefined : Number(g.max);
              const resumo = Number.isFinite(min) && (max === undefined || Number.isFinite(max))
                ? resumoGrupo({ id: g.id, name: g.name, min, ...(max === undefined ? {} : { max }), options: g.options.map((o) => ({ id: o.id, name: o.name, price: 0 })) })
                : "";
              return (
                <div key={g.id} className="card stack" style={{ gap: 10 }} role="group" aria-label={`Grupo ${i + 1}`}>
                  <div className="row wrap" style={{ gap: 8 }}>
                    <input aria-label={`Nome do grupo ${i + 1}`} className="input grow" style={{ minWidth: 160 }} placeholder="Nome do grupo (ex.: Extras)" maxLength={60} value={g.name} onChange={(e) => mudaGrupo(i, { name: e.target.value })} />
                    <button type="button" className="btn sm ghost" aria-label={`Subir o grupo ${i + 1}`} disabled={i === 0} onClick={() => mover(i, -1)}><ChevronUp className="icon" size={16} aria-hidden="true" /></button>
                    <button type="button" className="btn sm ghost" aria-label={`Descer o grupo ${i + 1}`} disabled={i === draft.grupos.length - 1} onClick={() => mover(i, 1)}><ChevronDown className="icon" size={16} aria-hidden="true" /></button>
                    <button type="button" className="btn sm danger" aria-label={`Remover o grupo ${i + 1}`} onClick={() => mudaGrupos((gs) => gs.filter((_, k) => k !== i))}><X className="icon" size={16} aria-hidden="true" /></button>
                  </div>
                  <div className="row wrap" style={{ gap: 12, alignItems: "flex-end" }}>
                    <label className="row" style={{ gap: 8 }}>
                      <input type="checkbox" checked={Number(g.min) >= 1} onChange={(e) => mudaGrupo(i, { min: e.target.checked ? "1" : "0" })} /> Obrigatório
                    </label>
                    <div className="field"><label htmlFor={`gmin${i}`}>Mínimo</label><input id={`gmin${i}`} className="input" type="number" min={0} style={{ width: 90 }} value={g.min} onChange={(e) => mudaGrupo(i, { min: e.target.value })} /></div>
                    <div className="field"><label htmlFor={`gmax${i}`}>Máximo</label><input id={`gmax${i}`} className="input" type="number" min={1} style={{ width: 110 }} placeholder="sem limite" value={g.max} onChange={(e) => mudaGrupo(i, { max: e.target.value })} /></div>
                    {resumo && <span className="small muted" aria-live="polite">{resumo}{Number(g.min) >= 1 ? " · Obrigatório" : ""}</span>}
                  </div>
                  {g.options.map((o, j) => (
                    <div key={o.id} className="row wrap" style={{ gap: 8 }}>
                      <input aria-label={`Opção ${j + 1} do grupo ${i + 1}`} className="input grow" style={{ minWidth: 140 }} placeholder="Opção (ex.: Bacon)" maxLength={60} value={o.name} onChange={(e) => mudaOpcao(i, j, { name: e.target.value })} />
                      <input aria-label={`Preço extra da opção ${j + 1} do grupo ${i + 1}`} className="input" style={{ width: 120 }} inputMode="decimal" placeholder={`+ ${currencySymbol()} 0,00`} value={o.price} onChange={(e) => mudaOpcao(i, j, { price: e.target.value })} />
                      <button type="button" className="btn sm ghost" aria-label={`Remover a opção ${j + 1} do grupo ${i + 1}`} onClick={() => mudaGrupo(i, { options: g.options.filter((_, n) => n !== j) })}><X className="icon" size={16} aria-hidden="true" /></button>
                    </div>
                  ))}
                  <div><button type="button" className="btn sm ghost" onClick={() => mudaGrupo(i, { options: [...g.options, { id: uid("op"), name: "", price: "" }] })}>+ Opção</button></div>
                </div>
              );
            })}
            {draft.grupos.length === 0 && <p className="small muted">Sem opções: o cliente pede o produto tal como está.</p>}
          </section>

          {err && <div className="alert bad" role="alert">{err}</div>}
          <button className="btn primary block" onClick={save} disabled={enviando}>Salvar</button>
        </Modal>
      )}
      {toast.node}
    </main>
  );
}
