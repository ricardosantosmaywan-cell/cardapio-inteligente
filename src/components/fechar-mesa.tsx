"use client";
/** Fecho da mesa: marca como a conta foi paga (um toque) ou divide-a por várias formas. Não processa pagamentos. */
import { useState } from "react";
import { Check } from "lucide-react";
import { Modal } from "@/components/ui";
import { formasPagamento, lerValor } from "@/lib/pagamento";
import type { Currency, FormaPagamento, Parcela } from "@/lib/types";
import { currencySymbol, money, toMoneyInput } from "@/lib/utils";

export function FecharMesa({ total, moeda, onFechar, onClose }: {
  total: number;
  moeda: Currency | undefined;
  onFechar: (pagamento?: FormaPagamento | Parcela[]) => void;
  onClose: () => void;
}) {
  const formas = formasPagamento(moeda);
  const [unica, setUnica] = useState<FormaPagamento | null>(null);
  /** null = conta paga de uma só forma; senão, o que o garçom escreveu em cada forma */
  const [dividir, setDividir] = useState<Partial<Record<FormaPagamento, string>> | null>(null);

  const valores = formas.map((f) => ({ forma: f.id, valor: lerValor(dividir?.[f.id] ?? "") }));
  const invalido = valores.some((v) => v.valor === null);
  const parcelas: Parcela[] = valores.flatMap((v) => (v.valor ? [{ forma: v.forma, valor: v.valor }] : []));
  const falta = total - parcelas.reduce((s, p) => s + p.valor, 0);
  const pronto = total === 0 || (dividir ? !invalido && falta === 0 : !!unica);

  const resto = (id: FormaPagamento) => {
    const atual = lerValor(dividir?.[id] ?? "") ?? 0;
    setDividir((d) => ({ ...d, [id]: toMoneyInput(Math.max(0, atual + falta)) }));
  };

  return (
    <Modal title="Fechar mesa" onClose={onClose}>
      <p>Total da conta: <b>{money(total)}</b></p>
      {total > 0 && !dividir && (
        <div className="stack" style={{ gap: 8 }}>
          <b id="fp-titulo">Como pagou?</b>
          <div className="grid" role="group" aria-labelledby="fp-titulo" style={{ gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            {formas.map((f) => (
              <button key={f.id} type="button" className={`btn${unica === f.id ? " primary" : ""}`} aria-pressed={unica === f.id} onClick={() => setUnica(f.id)}>
                {unica === f.id && <Check className="icon" size={18} aria-hidden="true" />}{f.nome}
              </button>
            ))}
          </div>
          <button type="button" className="btn ghost" onClick={() => setDividir(unica ? { [unica]: toMoneyInput(total) } : {})}>Dividir a conta</button>
        </div>
      )}
      {total > 0 && dividir && (
        <div className="stack" style={{ gap: 8 }}>
          <b>Quanto foi pago em cada forma ({currencySymbol()})</b>
          {formas.map((f) => (
            <div key={f.id} className="row" style={{ gap: 8 }}>
              <label htmlFor={`fp-${f.id}`} className="grow">{f.nome}</label>
              <input id={`fp-${f.id}`} className="input" style={{ width: 120 }} inputMode="decimal" placeholder="0,00" value={dividir[f.id] ?? ""} onChange={(e) => setDividir({ ...dividir, [f.id]: e.target.value })} />
              <button type="button" className="btn sm" disabled={invalido || falta <= 0} aria-label={`Pôr o que falta em ${f.nome}`} onClick={() => resto(f.id)}>O resto</button>
            </div>
          ))}
          <div className={`alert ${!invalido && falta === 0 ? "info" : "bad"}`} role="status">
            {invalido ? "Escreva os valores assim: 12,50" : falta > 0 ? `Falta ${money(falta)}` : falta < 0 ? `Passa ${money(-falta)} do total` : "A conta está certa"}
          </div>
          <button type="button" className="btn ghost" onClick={() => setDividir(null)}>Pagar tudo de uma só forma</button>
        </div>
      )}
      {total > 0 && <p className="muted small">Só fica registado; o pagamento é feito fora do sistema.</p>}
      <p className="muted small">Todos os celulares desta mesa passam para “Obrigado pela visita” e a mesa fica livre.</p>
      <div className="row">
        <button className="btn grow" onClick={onClose}>Cancelar</button>
        <button className="btn primary grow" disabled={!pronto} onClick={() => onFechar(total === 0 ? undefined : dividir ? parcelas : unica ?? undefined)}>Fechar mesa</button>
      </div>
    </Modal>
  );
}
