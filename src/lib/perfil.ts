/**
 * Regras do perfil da loja: telefone do WhatsApp por país, cor principal e validação do que o dono preenche.
 * Funções puras, usadas pelo ecrã do dono (e, mais tarde, pelo servidor do delivery).
 */
import { horaValida, validaHorarios } from "./horario";
import type { Perfil } from "./types";

export type Pais = "PT" | "BR";

/* ---------------------------------------------------------------- telefone */

/**
 * Número do WhatsApp só com dígitos e o indicativo do país, como o `wa.me` pede.
 * Portugal: telemóvel de 9 dígitos que começa por 9 (351 + 9). Brasil: DDD + número, 10 ou 11 dígitos (55 + DDD + número).
 */
export function normalizaTelefone(entrada: string, pais: Pais): { ok: true; digitos: string } | { ok: false; erro: string } {
  let d = entrada.replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (!d) return { ok: false, erro: "Informe o número do WhatsApp." };
  if (pais === "PT") {
    if (d.startsWith("351") && d.length === 12) d = d.slice(3);
    if (d.length !== 9) return { ok: false, erro: "Número de Portugal: 9 dígitos, por exemplo 912 345 678." };
    if (!d.startsWith("9")) return { ok: false, erro: "Use um número de telemóvel (começa por 9). O WhatsApp não funciona em telefone fixo." };
    return { ok: true, digitos: `351${d}` };
  }
  if (d.startsWith("55") && (d.length === 12 || d.length === 13)) d = d.slice(2);
  if (d.length !== 10 && d.length !== 11) return { ok: false, erro: "Número do Brasil: DDD e número, por exemplo (11) 91234-5678." };
  if (/^0/.test(d) || d.slice(0, 2) === "00") return { ok: false, erro: "O DDD não pode começar por 0." };
  return { ok: true, digitos: `55${d}` };
}

/** "351912345678" vira "+351 912 345 678"; "5511912345678" vira "+55 11 91234-5678". */
export function formataTelefone(digitos: string | undefined): string {
  if (!digitos) return "";
  if (digitos.startsWith("351") && digitos.length === 12) return `+351 ${digitos.slice(3, 6)} ${digitos.slice(6, 9)} ${digitos.slice(9)}`;
  if (digitos.startsWith("55") && (digitos.length === 12 || digitos.length === 13)) {
    const n = digitos.slice(4);
    return `+55 ${digitos.slice(2, 4)} ${n.length === 9 ? `${n.slice(0, 5)}-${n.slice(5)}` : `${n.slice(0, 4)}-${n.slice(4)}`}`;
  }
  return `+${digitos}`;
}

/** País de um número já guardado (com indicativo), ou null se não for de Portugal nem do Brasil. */
export const paisDoTelefone = (digitos: string | undefined): Pais | null =>
  digitos?.startsWith("351") && digitos.length === 12 ? "PT"
    : digitos?.startsWith("55") && (digitos.length === 12 || digitos.length === 13) ? "BR"
    : null;

/** Ligação para abrir uma conversa. `texto` é opcional. */
export const linkWhatsapp = (digitos: string, texto?: string) => `https://wa.me/${digitos}${texto ? `?text=${encodeURIComponent(texto)}` : ""}`;

/* ---------------------------------------------------------------- cor principal */

const HEX = /^#[0-9a-fA-F]{6}$/;
export const corValida = (s: unknown): s is string => typeof s === "string" && HEX.test(s);

type RGB = [number, number, number];
const paraRgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB;
const paraHex = (c: RGB) => `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")}`;
const mistura = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function luminancia([r, g, b]: RGB) {
  const f = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
/** Contraste entre duas cores (1 a 21). 4,5 é o mínimo recomendado para texto normal. */
export const contraste = (a: string, b: string) => {
  const [x, y] = [luminancia(paraRgb(a)), luminancia(paraRgb(b))];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

const BRANCO: RGB = [255, 255, 255];
const PRETO: RGB = [20, 20, 20];

export type TemaLoja = {
  brand: string;
  /** cor do texto sobre a cor principal (branco ou quase preto, a que tiver mais contraste) */
  ink: string;
  /** fundo suave (etiquetas, item de menu ativo) */
  soft: string;
  /** versão escura, legível como texto sobre o fundo suave */
  strong: string;
  /** versão escura para o fim dos degradês e botões ao passar o rato */
  deep: string;
  /** contraste do texto dos botões sobre a cor principal */
  contraste: number;
  /** aviso para o dono quando a cor torna o texto difícil de ler; null se estiver bem */
  aviso: string | null;
};

/** A partir da cor principal da loja, deriva as 5 cores do tema, garantindo texto legível. */
export function temaDaCor(hex: string): TemaLoja {
  const brand = hex.toLowerCase();
  const rgb = paraRgb(brand);
  const inkBranco = contraste(brand, "#ffffff");
  const inkPreto = contraste(brand, paraHex(PRETO));
  const ink = inkBranco >= inkPreto ? "#ffffff" : paraHex(PRETO);
  const melhor = Math.max(inkBranco, inkPreto);
  const soft = paraHex(mistura(rgb, BRANCO, 0.88));
  // escurece até o texto "strong" ser legível sobre o fundo suave
  let strong = brand;
  for (let t = 0.15; t <= 0.9; t += 0.05) {
    strong = paraHex(mistura(rgb, PRETO, t));
    if (contraste(strong, soft) >= 4.5) break;
  }
  return {
    brand,
    ink,
    soft,
    strong,
    deep: paraHex(mistura(rgb, PRETO, 0.28)),
    contraste: Math.round(melhor * 10) / 10,
    aviso: melhor < 4.5 ? "Com esta cor o texto dos botões fica difícil de ler. Experimente uma cor mais escura ou mais clara." : null,
  };
}

/* ---------------------------------------------------------------- validação do perfil */

export type ResultadoPerfil = { ok: true; perfil: Perfil } | { ok: false; erro: string };

const inteiro = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

/** Confere o que o dono preencheu e devolve o perfil limpo (telefone normalizado, textos aparados). */
export function validaPerfil(p: Perfil, pais: Pais): ResultadoPerfil {
  const out: Perfil = { ...p };

  if (p.color !== undefined && p.color !== "") {
    if (!corValida(p.color)) return { ok: false, erro: "Cor inválida. Use o formato #c8472b." };
    out.color = p.color.toLowerCase();
  } else delete out.color;

  const morada = (p.address ?? "").trim();
  if (morada.length > 160) return { ok: false, erro: "A morada é muito longa (máximo 160 caracteres)." };
  if (morada) out.address = morada;
  else delete out.address;

  const nomeLegal = (p.legalName ?? "").trim();
  if (nomeLegal.length > 120) return { ok: false, erro: "O nome legal é muito longo (máximo 120 caracteres)." };
  if (nomeLegal) out.legalName = nomeLegal;
  else delete out.legalName;
  const nif = (p.taxId ?? "").trim();
  if (nif.length > 30) return { ok: false, erro: "O número de contribuinte é muito longo (máximo 30 caracteres)." };
  if (nif) out.taxId = nif;
  else delete out.taxId;
  const email = (p.privacyEmail ?? "").trim();
  if (email && (email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) return { ok: false, erro: "E-mail de contacto inválido." };
  if (email) out.privacyEmail = email;
  else delete out.privacyEmail;

  if (p.whatsapp && p.whatsapp.trim()) {
    const t = normalizaTelefone(p.whatsapp, pais);
    if (!t.ok) return { ok: false, erro: t.erro };
    out.whatsapp = t.digitos;
  } else delete out.whatsapp;

  if (p.hours) {
    const e = validaHorarios(p.hours);
    if (e) return { ok: false, erro: e };
    for (const d of p.hours) for (const f of d.slots) if (!horaValida(f.start) || !horaValida(f.end)) return { ok: false, erro: "Horário inválido." };
  }

  if (p.delivery) {
    const d = p.delivery;
    if (!inteiro(d.minMinutes, 1, 240) || !inteiro(d.maxMinutes, 1, 240)) return { ok: false, erro: "Entrega: o tempo estimado deve estar entre 1 e 240 minutos." };
    if (d.minMinutes > d.maxMinutes) return { ok: false, erro: "Entrega: o tempo mínimo não pode ser maior que o máximo." };
    if (!inteiro(d.fee, 0, 100_000)) return { ok: false, erro: "Entrega: taxa inválida." };
    if (!inteiro(d.minOrder, 0, 1_000_000)) return { ok: false, erro: "Entrega: pedido mínimo inválido." };
  }
  if (p.pickup) {
    const r = p.pickup;
    if (!inteiro(r.minMinutes, 1, 240) || !inteiro(r.maxMinutes, 1, 240)) return { ok: false, erro: "Recolha: o tempo estimado deve estar entre 1 e 240 minutos." };
    if (r.minMinutes > r.maxMinutes) return { ok: false, erro: "Recolha: o tempo mínimo não pode ser maior que o máximo." };
  }
  return { ok: true, perfil: out };
}

/** "30 a 45 min" (ou "30 min" se forem iguais). */
export const textoTempo = (min: number, max: number) => (min === max ? `${min} min` : `${min} a ${max} min`);
