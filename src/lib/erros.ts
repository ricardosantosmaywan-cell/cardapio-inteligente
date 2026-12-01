/**
 * Ponto único para registar erros da aplicação.
 *
 * Hoje escreve na consola com o contexto (página e loja). Para ligar um serviço
 * (por exemplo Sentry), basta enviar o erro aqui dentro: todos os pontos de captura
 * (páginas, ecrã de erro, erros não tratados) já passam por esta função.
 */
export type ContextoErro = { origem: string; extra?: Record<string, unknown> };

/** Slug da loja a partir do endereço (/l/<slug>/...), para saber que loja teve o problema. */
const lojaDoEndereco = () => {
  if (typeof location === "undefined") return undefined;
  return /^\/l\/([^/]+)/.exec(location.pathname)?.[1];
};

export function reportError(erro: unknown, ctx: ContextoErro) {
  const e = erro instanceof Error ? erro : new Error(typeof erro === "string" ? erro : "Erro desconhecido");
  const info = {
    origem: ctx.origem,
    loja: lojaDoEndereco(),
    pagina: typeof location === "undefined" ? undefined : location.pathname,
    mensagem: e.message,
    ...ctx.extra,
  };
  console.error("[erro]", info, e);
}
