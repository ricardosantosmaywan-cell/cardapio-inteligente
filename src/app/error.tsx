"use client";
import { useEffect } from "react";
import { reportError } from "@/lib/erros";

/** Ecrã de erro de qualquer página: mostra uma mensagem clara e regista o problema. */
export default function Erro({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportError(error, { origem: "pagina", extra: { digest: error.digest } });
  }, [error]);

  return (
    <div className="screen-center">
      <div className="big-emoji" aria-hidden="true">⚠️</div>
      <h1 className="center">Algo correu mal</h1>
      <p className="muted center">Já registámos o problema. Tente de novo; se continuar, fale com o suporte.</p>
      <button className="btn primary block" onClick={reset}>Tentar de novo</button>
    </div>
  );
}
