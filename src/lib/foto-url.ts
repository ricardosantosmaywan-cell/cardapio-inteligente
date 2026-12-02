/**
 * Endereços e caminhos das fotos no armazenamento (Supabase Storage). Funções puras, usadas pelo ecrã e pelo servidor.
 *
 * Cada foto é um ficheiro em `fotos/<endereço-da-loja>/<id>.jpg`. O estado da loja guarda só o endereço público dela.
 * Fotos antigas ainda podem ser data URLs (`data:image/jpeg;base64,...`): continuam a funcionar até serem migradas.
 */
export const BUCKET = "fotos";

const MARCA = `/storage/v1/object/public/${BUCKET}/`;

/** `<slug>/<id>.jpg`: o primeiro nível é a loja, e as regras do banco só deixam cada loja escrever na sua pasta. */
export const caminhoFoto = (slug: string, id: string, ext: "jpg" | "png" | "webp" = "jpg") => `${slug}/${id}.${ext}`;

/** Caminho dentro do bucket a partir do endereço público, ou null se a foto não for do nosso armazenamento. */
export function caminhoDeUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const i = url.indexOf(MARCA);
  if (i < 0) return null;
  const resto = url.slice(i + MARCA.length).split(/[?#]/)[0];
  try {
    return resto ? decodeURIComponent(resto) : null;
  } catch {
    return null;
  }
}

export const ehFotoDoArmazenamento = (url: string | null | undefined) => caminhoDeUrl(url) !== null;

export const ehDataUrl = (s: string | null | undefined): s is string => typeof s === "string" && /^data:image\/(jpeg|png|webp);base64,/.test(s);

/** Lê uma data URL e devolve o tipo e os bytes. Null se não for uma imagem aceite. */
export function lerDataUrl(s: string): { mime: string; bytes: Uint8Array } | null {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(s);
  if (!m) return null;
  try {
    const bin = atob(m[2]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { mime: m[1], bytes };
  } catch {
    return null;
  }
}

export const extensaoDeMime = (mime: string) => (mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg");
