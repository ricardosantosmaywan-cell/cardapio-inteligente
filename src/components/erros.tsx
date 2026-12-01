"use client";
import { useEffect } from "react";
import { reportError } from "@/lib/erros";

/** Regista erros que nenhuma página tratou (código assíncrono, promessas rejeitadas). Não mostra nada. */
export function CapturaErros() {
  useEffect(() => {
    const onError = (e: ErrorEvent) => reportError(e.error ?? e.message, { origem: "janela" });
    const onRejection = (e: PromiseRejectionEvent) => reportError(e.reason, { origem: "promessa" });
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}
