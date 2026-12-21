"use client";
/**
 * Cardápio público do Plano 1: cabeçalho da loja, produtos, saco e envio pelo WhatsApp.
 * O desenho segue o modelo de referência (pedido.appfood.pt); a cor principal é a de cada loja.
 */
import { Onest } from "next/font/google";
import Link from "next/link";
import { useEffect, useState, type CSSProperties } from "react";
import { MapPin, MessageCircle, Minus, Plus, Search, Trash2, X } from "lucide-react";
import { FichaProduto } from "@/components/ficha-produto";
import { Folha } from "@/components/folha";
import { useLoja } from "@/components/loja";
import { calculaSacola, chaveSacola, impedimento, mensagemPedido, modosAtivos, palavras, totais, type Dados, type LinhaSacola, type Modo } from "@/lib/encomenda";
import { estadoLoja } from "@/lib/horario";
import { formasPagamento, lerValor } from "@/lib/pagamento";
import { contraste, corValida, linkWhatsapp, textoTempo } from "@/lib/perfil";
import { useDB, useTick } from "@/lib/store";
import type { DB, Offer, Product } from "@/lib/types";
import { money, offerLive } from "@/lib/utils";
import { LigacoesLegais } from "@/components/legal";
import "./cardapio-delivery.css";
import "./cardapio-glass.css";

const onest = Onest({ subsets: ["latin"], display: "swap" });

/** Fica guardado no telemóvel do cliente, para não escrever tudo outra vez. */
function useGuardado<T>(chave: string, inicial: T) {
  const [v, setV] = useState<T>(() => {
    try {
      const s = localStorage.getItem(chave);
      return s ? (JSON.parse(s) as T) : inicial;
    } catch {
      return inicial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(chave, JSON.stringify(v));
    } catch {
      /* sem armazenamento: continua a funcionar até fechar a página */
    }
  }, [chave, v]);
  return [v, setV] as const;
}

const DADOS: Dados = { nome: "", telefone: "", modo: "entrega", morada: "", localidade: "", pagamento: "", observacao: "" };

function Foto({ emoji, photo }: { emoji: string; photo?: string }) {
  return (
    <span className="rf-img" aria-hidden="true">
      {photo ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={photo} alt="" loading="lazy" decoding="async" /> : emoji}
    </span>
  );
}

function Cabecalho({ db }: { db: DB }) {
  const est = db.establishment;
  const estado = estadoLoja(est);
  const p = palavras(db);
  const entrega = est.delivery?.enabled ? est.delivery : null;
  const recolha = est.pickup?.enabled ? est.pickup : null;
  // "Aberto até 23:00" → título "Aberto" e por baixo "até 23:00"
  const detalhe = !estado.definido ? "" : estado.texto.replace(/^(Aberto|Fechada|Fechado)( · )?/, "").trim();
  const colunas = [
    // "Aberto" só quando o dono definiu um horário (ou fechou a loja à mão)
    ...(estado.definido ? [{ titulo: estado.aberta ? "Aberto" : "Fechado", sub: detalhe || (estado.aberta ? "agora" : "por agora"), ponto: estado.aberta ? "sim" : "nao" }] : []),
    ...(entrega ? [{ titulo: textoTempo(entrega.minMinutes, entrega.maxMinutes), sub: "Entrega", ponto: "" }] : []),
    ...(recolha ? [{ titulo: textoTempo(recolha.minMinutes, recolha.maxMinutes), sub: p.levantamento, ponto: "" }] : []),
    ...(entrega ? [{ titulo: entrega.fee ? money(entrega.fee) : "Grátis", sub: "Taxa", ponto: "" }] : []),
  ];
  return (
    <header>
      <div className="rf-topo">
        <span className="rf-logo" role="img" aria-label="Logotipo da loja">
          {est.logo ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={est.logo} alt="" /> : est.name.slice(0, 2).toUpperCase()}
        </span>
        <div className="rf-quem">
          <h1>{est.name}</h1>
          {est.address && <p><MapPin size={13} aria-hidden="true" /><span>{est.address}</span></p>}
        </div>
        {est.whatsapp && (
          <a className="rf-zap" href={linkWhatsapp(est.whatsapp)} target="_blank" rel="noreferrer">
            <span className="bola"><MessageCircle size={20} aria-hidden="true" /></span>
            <span className="legenda">Falar com a loja</span>
          </a>
        )}
      </div>
      {/* a faixa só mostra o que o dono preencheu */}
      {colunas.length > 0 && <div className="rf-estado" style={{ gridTemplateColumns: `repeat(${colunas.length}, minmax(0, 1fr))` }}>
        {colunas.map((c) => (
          <div key={c.sub}>
            <b>{c.ponto && <i className={c.ponto} aria-hidden="true" />}{c.titulo}</b>
            <small>{c.sub}</small>
          </div>
        ))}
      </div>}
      {!!entrega && entrega.minOrder > 0 && <p className="rf-minimo">Pedido mínimo para entrega: {money(entrega.minOrder)}</p>}
    </header>
  );
}

/** Imagem de destaque: a capa da loja, com a primeira oferta a decorrer por cima. */
function Destaque({ db, oferta }: { db: DB; oferta?: Offer }) {
  const imagem = db.establishment.cover ?? oferta?.photo;
  if (!imagem && !oferta) return null;
  return (
    <div className="rf-destaque">
      {imagem && /* eslint-disable-next-line @next/next/no-img-element */ <img src={imagem} alt="" />}
      {oferta && (
        <>
          <div className="veu" aria-hidden="true" />
          <div className="texto" aria-hidden="true"><b>{oferta.title}</b>{oferta.tag && <span>{oferta.tag}</span>}</div>
        </>
      )}
    </div>
  );
}

type Acoes = { quantos: (id: string) => number; abrir: (p: Product) => void; mais: (p: Product) => void; menos: (p: Product) => void };

function LinhaMenu({ p, acoes }: { p: Product; acoes: Acoes }) {
  const n = acoes.quantos(p.id);
  return (
    <li className={`rf-item${p.available ? "" : " fora"}`}>
      <button type="button" className="rf-abrir" disabled={!p.available} onClick={() => acoes.abrir(p)} aria-label={`Escolher ${p.name}`}>
        <Foto emoji={p.emoji} photo={p.photo} />
        <span className="rf-texto">
          <b>{p.name}</b>
          {p.description && <span className="desc">{p.description}</span>}
          <b className="preco">{money(p.price)}</b>
        </span>
      </button>
      {!p.available ? (
        <span className="rf-selo">Esgotado</span>
      ) : n > 0 ? (
        <div className="rf-pilha">
          <button type="button" aria-label={`Juntar ${p.name}`} onClick={() => acoes.mais(p)}><Plus size={16} strokeWidth={2.5} aria-hidden="true" /></button>
          <span>{n}</span>
          <button type="button" aria-label={`Tirar ${p.name}`} onClick={() => acoes.menos(p)}><Minus size={16} strokeWidth={2.5} aria-hidden="true" /></button>
        </div>
      ) : (
        <button type="button" className="rf-mais" aria-label={`Adicionar ${p.name}`} onClick={() => acoes.mais(p)}><Plus size={18} aria-hidden="true" /></button>
      )}
    </li>
  );
}

const TODOS = "todos";
const OFERTAS = "ofertas";

export function CardapioDelivery() {
  const db = useDB();
  const { slug, base, temModulo } = useLoja();
  useTick(30000);
  const [sacola, setSacola] = useGuardado<LinhaSacola[]>(`sacola-${slug}`, []);
  const [dados, setDados] = useGuardado<Dados>(`cliente-${slug}`, DADOS);
  const [saco, setSaco] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState(TODOS);
  const [aberto, setAberto] = useState<Product | null>(null);
  const [troco, setTroco] = useState("");

  const est = db.establishment;
  const p = palavras(db);
  // texto branco sobre a cor da loja, como no modelo; só em cores claras demais se usa o escuro
  const tinta = corValida(est.color) && contraste(est.color, "#ffffff") < 3 ? "var(--brand-ink)" : "#fff";
  const aberta = estadoLoja(est).aberta;
  const linhas = calculaSacola(db, sacola);
  const quantidade = sacola.reduce((s, l) => s + l.qty, 0);
  const modos = modosAtivos(db);
  const modo: Modo = modos.includes(dados.modo) ? dados.modo : (modos[0] ?? "entrega");
  const formas = formasPagamento(est.currency);
  const trocoLido = lerValor(troco);
  const d: Dados = { ...dados, modo, localidade: "", pagamento: formas.find((f) => f.id === dados.pagamento)?.id ?? formas[0].id, troco: trocoLido || undefined };
  const t = totais(db, linhas, modo);
  const falha = d.pagamento === "numerario" && trocoLido === null ? "O valor do troco escreve-se assim: 20,00" : impedimento(db, linhas, d, aberta);
  const muda = (x: Partial<Dados>) => setDados((a) => ({ ...a, ...x }));

  const juntar = (nova: LinhaSacola) =>
    setSacola((s) => {
      const k = chaveSacola(nova);
      const i = s.findIndex((l) => chaveSacola(l) === k);
      if (i < 0) return nova.qty > 0 ? [...s, nova] : s;
      const qty = Math.min(99, s[i].qty + nova.qty);
      return qty > 0 ? s.map((l, j) => (j === i ? { ...l, qty } : l)) : s.filter((_, j) => j !== i);
    });

  const quantos = (id: string) => sacola.filter((l) => l.productId === id).reduce((s, l) => s + l.qty, 0);
  const acoes: Acoes = {
    quantos,
    abrir: setAberto,
    // com opções é preciso escolher; sem opções entra logo no saco
    mais: (x) => (x.optionGroups?.length ? setAberto(x) : juntar({ productId: x.id, qty: 1 })),
    menos: (x) => {
      const ultima = [...sacola].reverse().find((l) => l.productId === x.id);
      if (ultima) juntar({ ...ultima, qty: -1 });
    },
  };

  const categorias = [...db.categories].sort((a, b) => a.order - b.order).filter((c) => db.products.some((x) => x.categoryId === c.id));
  const doMenu = categorias.flatMap((c) => db.products.filter((x) => x.categoryId === c.id));
  const ofertas = db.offers.filter((o) => offerLive(o)).sort((a, b) => a.order - b.order);
  const destaques = db.products.filter((x) => x.featured && x.available);
  const termo = busca.trim().toLowerCase();
  const escolhido = filtro === OFERTAS ? (ofertas.length ? OFERTAS : TODOS) : categorias.some((c) => c.id === filtro) ? filtro : TODOS;
  const lista = termo
    ? doMenu.filter((x) => `${x.name} ${x.description}`.toLowerCase().includes(termo))
    : escolhido === TODOS ? doMenu : doMenu.filter((x) => x.categoryId === escolhido);
  const tituloLista = termo ? "Resultados" : escolhido === TODOS ? "Menu" : categorias.find((c) => c.id === escolhido)?.name;
  const mostraOfertas = !termo && ofertas.length > 0 && (escolhido === TODOS || escolhido === OFERTAS);
  const chips = [
    { id: TODOS, nome: "Todos" },
    ...(ofertas.length ? [{ id: OFERTAS, nome: "Ofertas" }] : []),
    ...categorias.map((c) => ({ id: c.id, nome: c.name })),
  ];

  return (
    <main className={`rf ${onest.className}`} style={{ "--rf-tinta": tinta } as CSSProperties}>
      <Cabecalho db={db} />
      {!aberta && <p className="rf-fechada">{estadoLoja(est).texto}. {est.currency === "EUR" ? "Podes" : "Você pode"} ver o menu; o envio abre quando a loja abrir.</p>}
      <Destaque db={db} oferta={ofertas[0]} />

      {doMenu.length > 0 && (
        <label className="rf-pesquisa">
          <Search size={18} aria-hidden="true" />
          <input type="search" enterKeyHint="search" placeholder={p.pesquisar} aria-label={p.pesquisar} value={busca} onChange={(e) => setBusca(e.target.value)} />
        </label>
      )}
      {categorias.length > 0 && (
        <nav className="rf-chips" aria-label="Categorias">
          {chips.map((c) => (
            <button key={c.id} type="button" className={!termo && escolhido === c.id ? "on" : ""} aria-pressed={!termo && escolhido === c.id} onClick={() => { setFiltro(c.id); setBusca(""); }}>{c.nome}</button>
          ))}
        </nav>
      )}

      {!termo && escolhido === TODOS && destaques.length > 0 && (
        <section aria-label="Mais pedidos">
          <h2 className="rf-titulo">Mais pedidos</h2>
          <div className="rf-carrossel">
            {destaques.map((x) => (
              <div key={x.id} className="rf-cartao">
                <button type="button" className="rf-abrir" onClick={() => setAberto(x)} aria-label={`Ver ${x.name}`}>
                  <Foto emoji={x.emoji} photo={x.photo} />
                  <b>{x.name}</b>
                </button>
                <div className="rf-linha-entre">
                  <b>{money(x.price)}</b>
                  <button type="button" className="rf-mais cor" aria-label={`Adicionar já ${x.name}`} onClick={() => acoes.mais(x)}><Plus size={16} strokeWidth={2.5} aria-hidden="true" /></button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {mostraOfertas && (
        <section aria-label="Ofertas">
          <h2 className="rf-titulo">Ofertas</h2>
          <div className="rf-ofertas">
            {ofertas.map((o) => {
              const n = quantos(`offer:${o.id}`);
              return (
                <article key={o.id} className="rf-oferta">
                  <div className="rf-oferta-foto">
                    <Foto emoji={o.emoji} photo={o.photo} />
                    {o.normalPrice > o.price && <span className="poupa">{p.poupa} {money(o.normalPrice - o.price)}</span>}
                  </div>
                  <div className="rf-oferta-texto">
                    <h3>{o.title}</h3>
                    {o.tag && <p>{o.tag}</p>}
                    <div className="precos">
                      {o.normalPrice > o.price && <s>{money(o.normalPrice)}</s>}
                      <b>{money(o.price)}</b>
                      <button type="button" className="rf-botao pequeno" aria-label={`Adicionar ${o.title}`} onClick={() => juntar({ productId: `offer:${o.id}`, qty: 1 })}>{n ? `Adicionar (${n})` : "Adicionar"}</button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {escolhido !== OFERTAS || termo ? (
        <section aria-label={tituloLista}>
          <h2 className="rf-titulo">{tituloLista}</h2>
          {lista.length > 0 ? (
            <ul className="rf-lista">{lista.map((x) => <LinhaMenu key={x.id} p={x} acoes={acoes} />)}</ul>
          ) : (
            <p className="rf-vazio">{termo ? "Nada encontrado." : "O cardápio ainda está vazio."}</p>
          )}
        </section>
      ) : null}

      <footer className="rf-rodape">
        <p>{p.alergia}{est.currency === "EUR" && " Os alergénios indicados são os 14 de declaração obrigatória na UE."}</p>
        <p>Criado por <a href="https://ricardospereira.com" target="_blank" rel="noopener noreferrer">Ricardo Pereira</a></p>
        <p><LigacoesLegais /></p>
        <p>Área da equipa: <Link href={`${base}/dono`}>dono</Link>{temModulo("mesa") && <> · <Link href={`${base}/garcom`}>garçom</Link></>}</p>
      </footer>

      {quantidade > 0 && (
        <div className="rf-barra">
          <button type="button" onClick={() => setSaco(true)}>
            <span className="l">Ver {p.saco}</span>
            <span className="n">{quantidade} {quantidade === 1 ? "item" : "itens"}</span>
            <span className="v">{money(t.subtotal)}</span>
          </button>
        </div>
      )}

      {aberto && (
        <FichaProduto
          db={db}
          product={aberto}
          onClose={() => setAberto(null)}
          onAdicionar={(escolhas, qty, nota) => {
            juntar({ productId: aberto.id, escolhas, nota, qty });
            setAberto(null);
          }}
        />
      )}

      {saco && (
        <Folha nome={p.teuSaco} onClose={() => { setSaco(false); setEnviado(false); }}>
          <div className="rf-saco-topo">
            <h2>{p.teuSaco}</h2>
            <button type="button" className="rf-fechar" aria-label="Fechar" onClick={() => { setSaco(false); setEnviado(false); }}><X size={18} aria-hidden="true" /></button>
          </div>
          {enviado ? (
            <div className="rf-enviado">
              <span aria-hidden="true">📲</span>
              <h3>{p.carrega}</h3>
              <p>{p.enviado}</p>
              <button type="button" className="rf-botao" onClick={() => { setSacola([]); setTroco(""); muda({ observacao: "" }); setEnviado(false); setSaco(false); }}>Já enviei</button>
              <button type="button" className="rf-botao claro" onClick={() => setEnviado(false)}>Voltar ao pedido</button>
            </div>
          ) : linhas.length === 0 ? (
            <p className="rf-vazio">{p.vazio}</p>
          ) : (
            <form onSubmit={(e) => e.preventDefault()}>
              <div className="rf-saco">
                {linhas.map((l) => (
                  <div key={l.chave} className={`rf-no-saco${l.ok ? "" : " fora"}`}>
                    <Foto emoji={l.emoji} photo={l.photo} />
                    <div className="corpo">
                      <div className="rf-linha-entre alto">
                        <b>{l.nome}</b>
                        <button type="button" className="rf-lixo" aria-label="Retirar" onClick={() => juntar({ ...l, qty: -l.qty })}><Trash2 size={17} aria-hidden="true" /></button>
                      </div>
                      {l.opcoes && <small>{l.opcoes}</small>}
                      {l.nota && <small>Obs.: {l.nota}</small>}
                      <div className="rf-linha-entre">
                        <b>{money(l.preco * l.qty)}</b>
                        {l.ok ? (
                          <div className="rf-contador">
                            <button type="button" aria-label={`Menos um ${l.nome}`} onClick={() => juntar({ ...l, qty: -1 })}><Minus size={15} strokeWidth={2.4} aria-hidden="true" /></button>
                            <span>{l.qty}</span>
                            <button type="button" aria-label={`Mais um ${l.nome}`} onClick={() => juntar({ ...l, qty: 1 })}><Plus size={15} strokeWidth={2.4} aria-hidden="true" /></button>
                          </div>
                        ) : (
                          <span className="rf-selo">Já não disponível</span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}

                {modos.length > 0 && (
                  <>
                    <h3>{p.receber}</h3>
                    <div className="rf-modos" role="group" aria-label={p.receber} style={{ gridTemplateColumns: `repeat(${modos.length}, 1fr)` }}>
                      {modos.map((m) => <button key={m} type="button" className={modo === m ? "on" : ""} aria-pressed={modo === m} onClick={() => muda({ modo: m })}>{m === "entrega" ? "Entrega" : p.recolher}</button>)}
                    </div>
                  </>
                )}
                <input className="rf-campo" aria-label={p.nome} placeholder={p.nome} autoComplete="name" maxLength={60} value={dados.nome} onChange={(e) => muda({ nome: e.target.value })} />
                <input className="rf-campo" aria-label={p.telefoneAjuda} placeholder={p.telefoneAjuda} type="tel" inputMode="tel" autoComplete="tel" maxLength={20} value={dados.telefone} onChange={(e) => muda({ telefone: e.target.value })} />
                {modo === "entrega" && (
                  <textarea className="rf-campo area" aria-label={p.moradaAjuda} placeholder={p.moradaAjuda} autoComplete="street-address" rows={2} maxLength={200} value={dados.morada} onChange={(e) => muda({ morada: e.target.value })} />
                )}

                <h3>Pagamento</h3>
                <div className="rf-pilulas" role="group" aria-label="Pagamento">
                  {formas.map((f) => <button key={f.id} type="button" className={`rf-pilula${d.pagamento === f.id ? " on" : ""}`} aria-pressed={d.pagamento === f.id} onClick={() => muda({ pagamento: f.id })}>{f.nome}</button>)}
                </div>
                {d.pagamento === "numerario" && (
                  <input className="rf-campo" aria-label="Troco para quanto? (opcional)" placeholder="Troco para quanto? (opcional)" inputMode="decimal" value={troco} onChange={(e) => setTroco(e.target.value)} />
                )}
                <textarea className="rf-campo area" aria-label="Observações do pedido (opcional)" placeholder="Observações do pedido (opcional)" rows={2} maxLength={300} value={dados.observacao} onChange={(e) => muda({ observacao: e.target.value })} />

                <div className="rf-contas">
                  <div><span>Subtotal</span><span>{money(t.subtotal)}</span></div>
                  {modo === "entrega" && <div><span>Taxa de entrega</span><span>{money(t.taxa)}</span></div>}
                  <div className="total"><span>Total</span><span>{money(t.total)}</span></div>
                </div>
              </div>

              <div className="rf-pe">
                {falha && <p className="rf-aviso" role="status">{falha}</p>}
                <p className="rf-aceite">{p.aceitas(est.name)} <LigacoesLegais novaAba /></p>
                {falha ? (
                  <button type="button" className="rf-enviar" disabled>Enviar pedido no WhatsApp</button>
                ) : (
                  <a className="rf-enviar" href={linkWhatsapp(est.whatsapp!, mensagemPedido(db, linhas, d))} target="_blank" rel="noreferrer" onClick={() => setTimeout(() => setEnviado(true), 0)}>Enviar pedido no WhatsApp</a>
                )}
              </div>
            </form>
          )}
        </Folha>
      )}
    </main>
  );
}
