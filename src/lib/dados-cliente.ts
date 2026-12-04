/**
 * Lista dos dados a pedir ao lojista antes de montar a loja, pronta a colar no WhatsApp.
 * Acompanha o plano e o país. Ao mudar aqui, mudar também `docs/DOCUMENTACAO-CLIENTE.md`.
 */
import { PLANOS, temModuloEm, type PlanoId } from "./planos";

export function dadosDoCliente(plano: PlanoId, moeda: "EUR" | "BRL"): string {
  const pt = moeda === "EUR";
  const entrega = temModuloEm(PLANOS[plano].modulos, "whatsapp");
  const mesa = temModuloEm(PLANOS[plano].modulos, "mesa");
  const seccoes: [string, string[]][] = [
    ["A loja", [
      "Nome da loja (como o cliente vai ver)",
      pt ? "Morada" : "Endereço",
      entrega ? "Número de WhatsApp que vai receber os pedidos" : "Número de WhatsApp da loja",
      "E-mail do responsável (para aceder ao painel)",
      "Nome e telefone do responsável",
    ]],
    ["Imagem", ["Logótipo", "Foto de capa (fachada, sala ou um prato)", "Cor principal da marca"]],
    ["Horário", ["Horário de cada dia da semana, com pausas e dia de folga"]],
  ];
  if (entrega) seccoes.push(["Entrega e recolha", [
    "Faz entrega ao domicílio? Faz recolha no local?",
    "Tempo estimado de entrega e de recolha (mínimo e máximo)",
    "Taxa de entrega (ou se é grátis)",
    "Pedido mínimo",
    "Zona onde entrega",
  ]]);
  seccoes.push(["Menu", [
    "Categorias (ex.: Lanches, Porções, Bebidas)",
    "Para cada produto: nome, descrição e preço",
    "Foto de cada produto",
    "Opções e extras, com preço (ex.: tamanho, ponto da carne, molhos)",
    "Quantas opções o cliente pode ou tem de escolher",
    pt ? "Alergénios de cada produto" : "Alertas sobre alergénios (ex.: contém glúten)",
    "Produtos em destaque ou em promoção",
  ]]);
  seccoes.push(["Dados legais (privacidade e termos)", ["Nome legal (pessoa ou empresa)", pt ? "NIF" : "CNPJ ou CPF", "E-mail para assuntos de privacidade"]]);
  if (mesa) seccoes.push(["Pedido à mesa", ["Número de mesas", "Quantos funcionários vão atender", "Usa ecrã na cozinha?"]]);

  return [
    "*Dados para criar o seu cardápio digital*",
    ...seccoes.map(([titulo, itens], i) => `*${i + 1}. ${titulo}*\n${itens.map((x) => `☐ ${x}`).join("\n")}`),
    "Pode enviar o menu como o tiver (PDF, foto ou documento). As fotos devem ser enviadas como ficheiro, para não perderem qualidade. Não envie palavras-passe.",
  ].join("\n\n");
}
