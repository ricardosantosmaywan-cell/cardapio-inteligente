"use client";
import Link from "next/link";
import { createContext, CSSProperties, ReactNode, useContext, useEffect, useState } from "react";
import { configureStore, useDB, useMounted, useStoreStatus } from "@/lib/store";
import { initials, setCurrency } from "@/lib/utils";
import { corValida, temaDaCor } from "@/lib/perfil";
import { getSupabase, REMOTE } from "@/lib/supabase";
import { configLocal, isSuspendedLocal, limiteLocal } from "@/lib/local-lojas";
import { planoQueInclui, temModuloEm, type Modulo, type PlanoId } from "@/lib/planos";
import { ErrorState } from "@/components/ui";

type Ctx = {
  slug: string;
  base: string;
  limiteMesas: number | null;
  limiteGarcons: number | null;
  plano: PlanoId | null;
  /** null enquanto carrega. Quem decide é o servidor; isto só serve para mostrar ou esconder o que não foi contratado. */
  modulos: string[] | null;
  temModulo: (m: Modulo) => boolean;
};

const Ctx = createContext<Ctx>({ slug: "", base: "", limiteMesas: null, limiteGarcons: null, plano: null, modulos: null, temModulo: () => false });

/** Slug da loja atual, prefixo das rotas (`/l/<slug>`), limites e módulos contratados. */
export const useLoja = () => useContext(Ctx);

/**
 * Escolhe a loja pelo endereço, espera que o estado carregue e aplica a moeda da loja.
 * Tudo dentro de /l/[slug] passa por aqui.
 */
export function LojaProvider({ slug, children }: { slug: string; children: ReactNode }) {
  configureStore(slug);
  const mounted = useMounted();
  const status = useStoreStatus();
  const db = useDB();
  setCurrency(db.establishment.currency);
  // limites e módulos contratados (só o administrador os altera)
  const [cfg, setCfg] = useState<{ limiteMesas: number | null; limiteGarcons: number | null; plano: PlanoId | null; modulos: string[] | null }>({
    limiteMesas: null, limiteGarcons: null, plano: null, modulos: null,
  });
  useEffect(() => {
    setCfg({ limiteMesas: null, limiteGarcons: null, plano: null, modulos: null });
    if (!REMOTE) {
      const c = configLocal(slug);
      setCfg({ limiteMesas: limiteLocal(slug), limiteGarcons: c.limiteGarcons, plano: c.plano, modulos: c.modulos });
      return;
    }
    getSupabase()
      ?.from("lojas")
      .select("limite_mesas,limite_garcons,plano,modulos")
      .eq("slug", slug)
      .maybeSingle()
      .then(({ data }) =>
        setCfg({
          limiteMesas: data?.limite_mesas ?? null,
          limiteGarcons: data?.limite_garcons ?? null,
          plano: (data?.plano as PlanoId | undefined) ?? null,
          // loja sem a coluna (migração por correr): comporta-se como antes dos planos
          modulos: (data?.modulos as string[] | undefined) ?? ["mesa"],
        }),
      );
  }, [slug]);

  if (!mounted) return null;
  if (!REMOTE && isSuspendedLocal(slug)) {
    return (
      <div className="screen-center">
        <div className="big-emoji">🔒</div>
        <h1 className="center">Loja indisponível</h1>
        <p className="muted center">Este endereço não existe ou a loja está temporariamente suspensa.</p>
      </div>
    );
  }
  if (status === "loading") {
    return (
      <div className="screen-center">
        <div className="big-emoji">🍽️</div>
        <p className="muted center">Carregando…</p>
      </div>
    );
  }
  if (status === "error") {
    return (
      <div className="screen-center">
        <ErrorState onRetry={() => location.reload()} />
      </div>
    );
  }
  if (status === "missing") {
    return (
      <div className="screen-center">
        <div className="big-emoji">🔒</div>
        <h1 className="center">Loja indisponível</h1>
        <p className="muted center">Este endereço não existe ou a loja está temporariamente suspensa.</p>
      </div>
    );
  }
  // Tema da loja: a cor principal do perfil troca as cores de destaque em tudo o que está dentro desta loja
  // (cliente, garçom e dono). `display: contents` evita que o contentor mexa no layout.
  const tema = corValida(db.establishment.color) ? temaDaCor(db.establishment.color) : null;
  const estilo = (
    tema
      ? { display: "contents", "--brand": tema.brand, "--brand-ink": tema.ink, "--brand-soft": tema.soft, "--brand-strong": tema.strong, "--brand-deep": tema.deep }
      : { display: "contents" }
  ) as CSSProperties;
  return (
    <Ctx.Provider value={{ slug, base: `/l/${slug}`, ...cfg, temModulo: (m) => temModuloEm(cfg.modulos, m) }}>
      <div style={estilo}>{children}</div>
    </Ctx.Provider>
  );
}

/** Logótipo da loja: a imagem do perfil, ou as iniciais do nome enquanto não houver imagem. */
export function Logo({ xl, style }: { xl?: boolean; style?: CSSProperties }) {
  const { name, logo } = useDB().establishment;
  return (
    <span className={`logo${xl ? " xl" : ""}${logo ? " img" : ""}`} style={style} role="img" aria-label="Logotipo da loja">
      {logo ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={logo} alt="" /> : initials(name)}
    </span>
  );
}

/** Ecrã mostrado quando se abre uma área de um módulo que o plano da loja não inclui. */
export function ModuloIndisponivel({ modulo, publico = false }: { modulo: Modulo; publico?: boolean }) {
  const { base } = useLoja();
  return (
    <div className="screen-center" role="alert">
      <div className="big-emoji" aria-hidden="true">🔒</div>
      <h1 className="center">{publico ? "Indisponível" : "Fora do plano contratado"}</h1>
      <p className="muted center">
        {publico
          ? `${modulo === "mesa" ? "O cardápio por mesa" : "As encomendas"} não ${modulo === "mesa" ? "está ativo" : "estão ativas"} neste estabelecimento. Fale com a equipa.`
          : `Esta área não está incluída no plano desta loja. Disponível no ${planoQueInclui(modulo)}.`}
      </p>
      <Link href={base} className="btn block">← Voltar</Link>
    </div>
  );
}

/** Mostra o conteúdo só se a loja tem o módulo. Enquanto os módulos carregam, não mostra nada. */
export function RequerModulo({ modulo, publico, children }: { modulo: Modulo; publico?: boolean; children: ReactNode }) {
  const { modulos } = useLoja();
  if (modulos === null) return null;
  if (!temModuloEm(modulos, modulo)) return <ModuloIndisponivel modulo={modulo} publico={publico} />;
  return <>{children}</>;
}
