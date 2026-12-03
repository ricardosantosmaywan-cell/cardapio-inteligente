"use client";
/**
 * O ecrã da cozinha num aparelho autorizado: "Quem está na cozinha?", o código de 4 números,
 * e depois o quadro dos pedidos com o nome de quem está de turno.
 */
import Link from "next/link";
import { FormEvent, ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { Delete, UserRoundCog } from "lucide-react";
import { Logo, ModuloIndisponivel, useLoja } from "@/components/loja";
import { QuadroCozinha } from "@/components/quadro-cozinha";
import { ErrorState, Skeleton } from "@/components/ui";
import { useCozinhaLocal, useCozinhaServidor } from "@/lib/cozinha";
import { aparelho, contarProntoLocal, gravarChave, lerChave, textoEntrada, textoErro, type EstadoAparelho } from "@/lib/cozinha-codigo";
import { temModuloEm } from "@/lib/planos";
import { useDB } from "@/lib/store";
import { REMOTE } from "@/lib/supabase";
import { hhmm } from "@/lib/utils";

/** Se este aparelho foi autorizado pelo dono, mostra o ecrã por código; senão, o login normal. */
export function PortaoCozinha({ children }: { children: ReactNode }) {
  const { slug } = useLoja();
  const [chave, setChave] = useState<string | null>(() => lerChave(slug));
  const [retirado, setRetirado] = useState(false);

  const invalidar = useCallback(() => {
    gravarChave(slug, null);
    setChave(null);
    setRetirado(true);
  }, [slug]);

  if (chave) return <Quiosque chave={chave} onInvalida={invalidar} />;
  return (
    <>
      {retirado && <div className="alert warn" role="alert" style={{ margin: 16 }}>O dono retirou a autorização deste aparelho.</div>}
      {children}
    </>
  );
}

function Quiosque({ chave, onInvalida }: { chave: string; onInvalida: () => void }) {
  const { slug, base, modulos } = useLoja();
  const db = useDB();
  const [estado, setEstado] = useState<EstadoAparelho | null>(null);
  const [trocar, setTrocar] = useState(false);

  const ler = useCallback(async () => {
    const r = await aparelho.estado(slug, chave);
    if (!r.ok && r.erro === "aparelho_invalido") return onInvalida();
    setEstado(r);
  }, [slug, chave, onInvalida]);

  // confirma quem está de turno: o dono pode desativar a pessoa ou retirar o aparelho a qualquer momento
  useEffect(() => {
    void ler();
    const t = setInterval(() => document.visibilityState === "visible" && void ler(), 5000);
    return () => clearInterval(t);
  }, [ler]);

  if (modulos === null) return null;
  if (!temModuloEm(modulos, "mesa")) return <ModuloIndisponivel modulo="mesa" />;
  if (!estado) return <main className="shell" aria-busy="true" aria-label="A carregar"><Skeleton h={200} /></main>;
  if (!estado.ok) {
    return (
      <main className="shell">
        <h1>Cozinha</h1>
        <div className="card"><ErrorState title="Não foi possível abrir a cozinha" hint={textoErro(estado.erro)} onRetry={() => void ler()} /></div>
      </main>
    );
  }

  const pessoa = estado.pessoa;
  const terminarTurno = async () => {
    await aparelho.sair(slug, chave);
    setTrocar(false);
    await ler();
  };

  if (!pessoa || trocar) {
    return (
      <Teclado
        chave={chave}
        espera={estado.espera}
        atual={pessoa?.nome}
        onCancelar={pessoa ? () => setTrocar(false) : undefined}
        onTerminar={pessoa ? () => void terminarTurno() : undefined}
        onEntrou={async () => {
          await ler();
          setTrocar(false);
        }}
        onInvalida={onInvalida}
      />
    );
  }

  return (
    <div className="tablet">
      <div className="topbar no-print">
        <div className="topbar-inner">
          <Link href={base} className="brandmark">
            <Logo />
            <span className="brandname">{db.establishment.name}</span>
          </Link>
          <div className="row wrap" style={{ marginLeft: "auto", justifyContent: "flex-end" }}>
            <span role="status"><b>{pessoa.nome}</b> <span className="muted">· na cozinha desde {hhmm(pessoa.desde)}</span></span>
            <button className="btn sm" onClick={() => setTrocar(true)}><UserRoundCog className="icon" size={18} aria-hidden="true" />Trocar de pessoa</button>
          </div>
        </div>
      </div>
      {/* a chave por pessoa recomeça o quadro quando muda o turno */}
      <Pedidos key={pessoa.desde} chave={chave} nome={pessoa.nome} />
    </div>
  );
}

function PedidosServidor({ chave }: { chave: string }) {
  const { slug } = useLoja();
  const args = { p_slug: slug, p_chave: chave };
  const k = useCozinhaServidor({ fn: "cozinha_pedidos_aparelho", args }, { fn: "cozinha_marcar_aparelho", args });
  return <QuadroCozinha k={k} />;
}

function PedidosLocal({ chave, nome }: { chave: string; nome: string }) {
  const { slug } = useLoja();
  const k = useCozinhaLocal(nome, (id, estado) => contarProntoLocal(slug, chave, id, estado));
  return <QuadroCozinha k={k} />;
}

const Pedidos = ({ chave, nome }: { chave: string; nome: string }) => (REMOTE ? <PedidosServidor chave={chave} /> : <PedidosLocal chave={chave} nome={nome} />);

function Teclado({
  chave, espera, atual, onEntrou, onCancelar, onTerminar, onInvalida,
}: {
  chave: string;
  espera: number;
  atual?: string;
  onEntrou: () => Promise<void>;
  onCancelar?: () => void;
  onTerminar?: () => void;
  onInvalida: () => void;
}) {
  const { slug } = useLoja();
  const db = useDB();
  const [codigo, setCodigo] = useState("");
  const [erro, setErro] = useState("");
  const [busy, setBusy] = useState(false);
  const campo = useRef<HTMLInputElement>(null);
  useEffect(() => campo.current?.focus(), []);

  const enviar = async (c: string) => {
    setBusy(true);
    setErro("");
    const r = await aparelho.entrar(slug, chave, c);
    setCodigo("");
    if (r.ok) await onEntrou();
    else if (r.erro === "aparelho_invalido") onInvalida();
    else setErro(textoEntrada(r));
    setBusy(false);
  };

  const escrever = (v: string) => {
    if (busy) return;
    const c = v.replace(/\D/g, "").slice(0, 4);
    setCodigo(c);
    if (c.length === 4) void enviar(c);
  };

  return (
    <div className="screen-center tablet">
      <div className="row" style={{ justifyContent: "center", gap: 12 }}>
        <Logo />
        <span className="brandname">{db.establishment.name}</span>
      </div>
      <h1 className="center">Quem está na cozinha?</h1>
      <p className="muted center">{atual ? `Agora: ${atual}. A próxima pessoa escreve o código dela.` : "Escreva o seu código de 4 números."}</p>
      <form className="stack" onSubmit={(e: FormEvent) => e.preventDefault()}>
        <div className="field">
          <label htmlFor="cod" className="center">Código</label>
          <input
            id="cod"
            ref={campo}
            className="input center"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={4}
            value={codigo}
            onChange={(e) => escrever(e.target.value)}
            style={{ fontSize: "2rem", letterSpacing: "0.6em", textAlign: "center" }}
          />
        </div>
        <div className="grid" style={{ gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
          {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((n) => (
            <button key={n} type="button" className="btn" style={{ fontSize: "1.5rem" }} disabled={busy} onClick={() => escrever(codigo + n)}>{n}</button>
          ))}
          <button type="button" className="btn ghost" disabled={busy} onClick={() => setCodigo("")}>Limpar</button>
          <button type="button" className="btn" style={{ fontSize: "1.5rem" }} disabled={busy} onClick={() => escrever(codigo + "0")}>0</button>
          <button type="button" className="btn ghost" disabled={busy} aria-label="Apagar o último número" onClick={() => setCodigo(codigo.slice(0, -1))}><Delete size={24} aria-hidden="true" /></button>
        </div>
      </form>
      {erro ? (
        <div className="alert bad" role="alert">{erro}</div>
      ) : espera > 0 ? (
        <div className="alert warn" role="alert">{textoEntrada({ ok: false, erro: "bloqueado", espera })}</div>
      ) : null}
      {onTerminar && <button className="btn block" onClick={onTerminar}>Terminar o turno de {atual}</button>}
      {onCancelar && <button className="btn ghost block" onClick={onCancelar}>Voltar aos pedidos</button>}
    </div>
  );
}
