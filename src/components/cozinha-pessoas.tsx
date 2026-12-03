"use client";
/** Painel do dono: pessoas da cozinha (nome e código), aparelhos autorizados e turnos. */
import { FormEvent, useCallback, useEffect, useState } from "react";
import { KeyRound, MonitorSmartphone, Pencil, Trash2, UserPlus } from "lucide-react";
import { useLoja } from "@/components/loja";
import { ErrorState, Modal, Skeleton, useToast } from "@/components/ui";
import { CODIGO_RE, gestao, gravarChave, type GestaoCozinha, type PessoaCozinha } from "@/lib/cozinha-codigo";
import { setRole } from "@/lib/store";
import { getSupabase, REMOTE } from "@/lib/supabase";
import { hhmm, locale } from "@/lib/utils";

const quando = (ts: number) => `${new Date(ts).toLocaleDateString(locale(), { day: "2-digit", month: "2-digit" })} ${hhmm(ts)}`;
const so4 = (v: string) => v.replace(/\D/g, "").slice(0, 4);

export function CozinhaPessoas() {
  const { slug, base } = useLoja();
  const toast = useToast();
  const [dados, setDados] = useState<GestaoCozinha | null>(null);
  const [erro, setErro] = useState("");
  const [nome, setNome] = useState("");
  const [codigo, setCodigo] = useState("");
  const [formErro, setFormErro] = useState("");
  const [busy, setBusy] = useState(false);
  const [editar, setEditar] = useState<(PessoaCozinha & { codigo: string }) | null>(null);
  const [editErro, setEditErro] = useState("");
  const [autorizar, setAutorizar] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    try {
      setDados(await gestao.ler(slug));
      setErro("");
    } catch (e) {
      setErro((e as Error).message);
    }
  }, [slug]);
  useEffect(() => {
    void carregar();
  }, [carregar]);

  const fazer = async (f: () => Promise<void>, ok: string) => {
    try {
      await f();
      toast.show(ok);
    } catch (e) {
      toast.show((e as Error).message);
    }
    await carregar();
  };

  const adicionar = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFormErro("");
    try {
      await gestao.gravarPessoa(slug, { nome, codigo, ativo: true });
      toast.show(`${nome.trim()} já pode entrar na cozinha`);
      setNome("");
      setCodigo("");
      await carregar();
    } catch (x) {
      setFormErro((x as Error).message);
    }
    setBusy(false);
  };

  const guardar = async () => {
    if (!editar) return;
    try {
      await gestao.gravarPessoa(slug, { id: editar.id, nome: editar.nome, codigo: editar.codigo || undefined, ativo: editar.ativo });
      setEditar(null);
      toast.show("Alterado");
      await carregar();
    } catch (x) {
      setEditErro((x as Error).message);
    }
  };

  /** Autoriza este aparelho e termina a sessão do dono, para a cozinha não ficar com acesso à gestão. */
  const usarEsteAparelho = async () => {
    try {
      const chave = await gestao.autorizar(slug, autorizar ?? "");
      gravarChave(slug, chave);
      if (REMOTE) await getSupabase()?.auth.signOut({ scope: "local" });
      else setRole(null);
      window.location.assign(`${base}/cozinha`);
    } catch (x) {
      setAutorizar(null);
      toast.show((x as Error).message);
    }
  };

  if (erro) return <div className="card"><ErrorState title="Não foi possível carregar a cozinha" hint={erro} onRetry={() => void carregar()} /></div>;
  if (!dados) return <div className="card stack" aria-busy="true" aria-label="A carregar"><Skeleton h={22} w="30%" /><Skeleton h={48} /></div>;

  return (
    <section className="card stack" aria-labelledby="cp-titulo">
      <h2 id="cp-titulo" className="row" style={{ gap: 10 }}><KeyRound size={22} aria-hidden="true" />Pessoas da cozinha (código)</h2>
      <p className="muted small">
        Sem e-mail nem senha: cada pessoa tem um nome e um código de 4 números, que só funciona nos aparelhos que autorizar.
        Fica registado quem esteve de turno e quantos pedidos marcou como prontos.
      </p>

      <form className="row wrap" style={{ alignItems: "flex-end" }} onSubmit={adicionar}>
        <div className="field grow" style={{ minWidth: 180 }}>
          <label htmlFor="cp-nome">Nome</label>
          <input id="cp-nome" className="input" maxLength={40} value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Maria" />
        </div>
        <div className="field" style={{ maxWidth: 160 }}>
          <label htmlFor="cp-cod">Código (4 números)</label>
          <input id="cp-cod" className="input" inputMode="numeric" autoComplete="off" value={codigo} onChange={(e) => setCodigo(so4(e.target.value))} />
        </div>
        <button className="btn primary" disabled={busy || !nome.trim() || !CODIGO_RE.test(codigo)}><UserPlus className="icon" size={18} aria-hidden="true" />Criar pessoa</button>
      </form>
      {formErro && <div className="alert bad" role="alert">{formErro}</div>}

      {dados.pessoas.length > 0 && (
        <div className="table-scroll">
          <table className="data" aria-label="Pessoas da cozinha">
            <thead><tr><th>Nome</th><th>Estado</th><th>Ações</th></tr></thead>
            <tbody>
              {dados.pessoas.map((p) => (
                <tr key={p.id}>
                  <td className="bold" data-label="Nome">{p.nome}</td>
                  <td data-label="Estado"><span className={`badge ${p.ativo ? "ok" : ""}`}>{p.ativo ? "Ativa" : "Desativada"}</span></td>
                  <td className="right" data-label="">
                    <button className="btn sm" aria-label={`Editar ${p.nome}`} onClick={() => { setEditErro(""); setEditar({ ...p, codigo: "" }); }}><Pencil className="icon" size={15} aria-hidden="true" />Editar</button>{" "}
                    <button className="btn sm" aria-label={`${p.ativo ? "Desativar" : "Ativar"} ${p.nome}`} onClick={() => void fazer(() => gestao.gravarPessoa(slug, { id: p.id, nome: p.nome, ativo: !p.ativo }), p.ativo ? "Desativada" : "Ativada")}>{p.ativo ? "Desativar" : "Ativar"}</button>{" "}
                    <button className="btn sm danger" aria-label={`Apagar ${p.nome}`} onClick={() => { if (confirm(`Apagar ${p.nome}? O código deixa de funcionar; os turnos passados continuam na lista.`)) void fazer(() => gestao.apagarPessoa(slug, p.id), "Apagada"); }}><Trash2 className="icon" size={15} aria-hidden="true" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h3>Aparelhos da cozinha</h3>
      {dados.aparelhos.length === 0 ? (
        <p className="muted small">Nenhum aparelho autorizado. Abra esta página <b>no próprio tablet da cozinha</b> e carregue no botão abaixo.</p>
      ) : (
        <ul className="stack" style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {dados.aparelhos.map((a) => (
            <li key={a.id} className="row between wrap">
              <span><b>{a.nome}</b> <span className="muted small">· autorizado em {quando(a.criadoEm)}{a.pessoa ? ` · agora: ${a.pessoa}` : ""}</span></span>
              <button className="btn sm danger" aria-label={`Retirar ${a.nome}`} onClick={() => { if (confirm(`Retirar “${a.nome}”? Deixa de aceitar códigos.`)) void fazer(() => gestao.revogar(slug, a.id), "Aparelho retirado"); }}>Retirar</button>
            </li>
          ))}
        </ul>
      )}
      <button className="btn" style={{ alignSelf: "flex-start" }} onClick={() => setAutorizar("Tablet da cozinha")}><MonitorSmartphone className="icon" size={18} aria-hidden="true" />Usar este aparelho na cozinha</button>

      {dados.turnos.length > 0 && (
        <>
          <h3>Turnos recentes</h3>
          <div className="table-scroll">
            <table className="data" aria-label="Turnos recentes">
              <thead><tr><th>Quem</th><th>Desde</th><th>Até</th><th>Prontos</th><th>Aparelho</th></tr></thead>
              <tbody>
                {dados.turnos.map((t) => (
                  <tr key={t.id}>
                    <td className="bold" data-label="Quem">{t.nome}</td>
                    <td data-label="Desde">{quando(t.inicio)}</td>
                    <td data-label="Até">{t.fim ? quando(t.fim) : <span className="badge ok">Na cozinha</span>}</td>
                    <td data-label="Prontos">{t.prontos}</td>
                    <td className="muted" data-label="Aparelho">{t.aparelho}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {editar && (
        <Modal title={`Editar ${editar.nome}`} onClose={() => setEditar(null)}>
          <div className="field"><label htmlFor="ce-nome">Nome</label><input id="ce-nome" className="input" maxLength={40} value={editar.nome} onChange={(e) => setEditar({ ...editar, nome: e.target.value })} /></div>
          <div className="field">
            <label htmlFor="ce-cod">Código novo (deixe vazio para manter)</label>
            <input id="ce-cod" className="input" inputMode="numeric" autoComplete="off" value={editar.codigo} onChange={(e) => setEditar({ ...editar, codigo: so4(e.target.value) })} />
          </div>
          {editErro && <div className="alert bad" role="alert">{editErro}</div>}
          <button className="btn primary block" onClick={() => void guardar()}>Guardar</button>
        </Modal>
      )}

      {autorizar !== null && (
        <Modal title="Usar este aparelho na cozinha?" onClose={() => setAutorizar(null)}>
          <p>Este aparelho passa a abrir a cozinha só com os códigos das pessoas. <b>A sua sessão de dono termina aqui</b>, para ninguém na cozinha mexer na gestão.</p>
          <div className="field"><label htmlFor="ca-nome">Nome do aparelho</label><input id="ca-nome" className="input" maxLength={40} value={autorizar} onChange={(e) => setAutorizar(e.target.value)} /></div>
          {!dados.pessoas.some((p) => p.ativo) && <div className="alert warn small">Ainda não criou nenhuma pessoa: sem isso ninguém consegue entrar.</div>}
          <button className="btn primary block" onClick={() => void usarEsteAparelho()}>Autorizar e sair</button>
        </Modal>
      )}
      {toast.node}
    </section>
  );
}
