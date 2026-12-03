"use client";
/** Painel que sobe do fundo do ecrã, usado pela folha do produto e pelo saco. */
import { useEffect, useRef, type ReactNode } from "react";

export function Folha({ nome, onClose, children }: { nome: string; onClose: () => void; children: ReactNode }) {
  const painel = useRef<HTMLDivElement>(null);
  const fechar = useRef(onClose);
  fechar.current = onClose;
  useEffect(() => {
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden"; // o cardápio por trás não anda
    painel.current?.focus();
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && fechar.current();
    window.addEventListener("keydown", tecla);
    return () => {
      document.body.style.overflow = antes;
      window.removeEventListener("keydown", tecla);
    };
  }, []);
  return (
    <>
      <div className="rf-fundo" onClick={onClose} aria-hidden="true" />
      <div ref={painel} className="rf-folha" role="dialog" aria-modal="true" aria-label={nome} tabIndex={-1}>
        {children}
      </div>
    </>
  );
}
