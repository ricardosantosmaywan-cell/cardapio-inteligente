"use client";
import { useEffect } from "react";
import { reportError } from "@/lib/erros";

/** Último recurso: erro no próprio layout da aplicação. Precisa de trazer o seu <html>. */
export default function ErroGlobal({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportError(error, { origem: "layout", extra: { digest: error.digest } });
  }, [error]);

  return (
    <html lang="pt-BR">
      <body style={{ fontFamily: "system-ui, sans-serif", display: "grid", placeItems: "center", minHeight: "100vh", margin: 0, padding: 24, textAlign: "center" }}>
        <div>
          <h1>Algo correu mal</h1>
          <p>Já registámos o problema. Tente de novo.</p>
          <button onClick={reset} style={{ padding: "10px 18px", fontSize: 16 }}>Tentar de novo</button>
        </div>
      </body>
    </html>
  );
}
