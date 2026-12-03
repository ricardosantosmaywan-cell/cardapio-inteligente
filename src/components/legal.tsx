"use client";
import Link from "next/link";
import { ReactNode, useState } from "react";
import { useLoja } from "@/components/loja";
import { useDB } from "@/lib/store";
import { formataTelefone, linkWhatsapp } from "@/lib/perfil";

/**
 * Política de privacidade e termos de cada loja (passo 1.6). O responsável pelos dados é a loja; o texto
 * usa só o que o dono preencheu no Perfil. Escrito para Portugal; nas lojas do Brasil muda a lei citada.
 * Se o sistema passar a recolher, guardar ou enviar dados de outra forma, atualizar este texto e a data.
 */
const ATUALIZADO = "3 de dezembro de 2026";

const Externa = ({ href, children }: { href: string; children: ReactNode }) => <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>;

/** Ligações para o rodapé do cardápio, o saco e a entrada da mesa. */
export function LigacoesLegais({ novaAba = false }: { novaAba?: boolean }) {
  const { base } = useLoja();
  const eur = useDB().establishment.currency === "EUR";
  const alvo = novaAba ? { target: "_blank", rel: "noopener" } : {};
  return (
    <>
      <Link href={`${base}/privacidade`} {...alvo}>Privacidade</Link>
      {" · "}
      <Link href={`${base}/termos`} {...alvo}>Termos</Link>
      {eur && <>{" · "}<Externa href="https://www.livroreclamacoes.pt">Livro de Reclamações</Externa></>}
    </>
  );
}

/** Quem é a loja e como a contactar. */
function Loja() {
  const est = useDB().establishment;
  const eur = est.currency === "EUR";
  return (
    <ul>
      <li><b>{est.legalName || est.name}</b>{est.legalName && est.legalName !== est.name ? ` (${est.name})` : ""}</li>
      {est.taxId && <li>{eur ? "NIF" : "CNPJ ou CPF"}: {est.taxId}</li>}
      {est.address && <li>{eur ? "Morada" : "Endereço"}: {est.address}</li>}
      {est.privacyEmail && <li>E-mail: <a href={`mailto:${est.privacyEmail}`}>{est.privacyEmail}</a></li>}
      {est.whatsapp && <li>WhatsApp: <Externa href={linkWhatsapp(est.whatsapp)}>{formataTelefone(est.whatsapp)}</Externa></li>}
      {!est.privacyEmail && !est.whatsapp && <li>Contacto: junto da equipa, no estabelecimento.</li>}
    </ul>
  );
}

function Pagina({ titulo, children }: { titulo: string; children: ReactNode }) {
  const { base } = useLoja();
  const { name } = useDB().establishment;
  return (
    <main className="legal">
      <Link href={base} className="btn sm">← Voltar ao cardápio</Link>
      <header>
        <h1>{titulo}</h1>
        <p className="muted small">{name} · Última atualização: {ATUALIZADO}</p>
      </header>
      {children}
      <p className="small"><LigacoesLegais /></p>
    </main>
  );
}

/** Apaga o saco e os dados do cliente que ficaram guardados neste aparelho, para esta loja. */
function ApagarDoAparelho() {
  const { slug } = useLoja();
  const [feito, setFeito] = useState(false);
  return (
    <p>
      <button
        type="button"
        className="btn sm"
        onClick={() => {
          try {
            localStorage.removeItem(`cliente-${slug}`);
            localStorage.removeItem(`sacola-${slug}`);
          } catch { /* sem armazenamento não há nada para apagar */ }
          setFeito(true);
        }}
      >
        Apagar os meus dados deste aparelho
      </button>
      {feito && <span role="status"> Dados apagados.</span>}
    </p>
  );
}

export function Privacidade() {
  const { temModulo } = useLoja();
  const est = useDB().establishment;
  const eur = est.currency === "EUR";
  const lei = eur ? "RGPD" : "LGPD";
  const encomendas = temModulo("whatsapp");
  const mesa = temModulo("mesa");
  return (
    <Pagina titulo="Política de privacidade">
      <section>
        <h2>Quem é responsável pelos seus dados</h2>
        <p>O estabelecimento abaixo decide como os dados são usados:</p>
        <Loja />
        <p>O sistema Cardápio inteligente fornece a ferramenta e trata os dados em nome do estabelecimento.</p>
      </section>

      <section>
        <h2>Que dados são tratados</h2>
        {encomendas && (
          <p><b>Encomendas pelo WhatsApp:</b> nome, telemóvel, morada (se pedir entrega), forma de pagamento, produtos e observações. Com estes dados é escrita uma mensagem que só chega ao estabelecimento quando carrega em enviar no WhatsApp. O sistema não guarda a encomenda nos seus servidores.</p>
        )}
        {mesa && (
          <p><b>Pedidos à mesa:</b> nome, telemóvel (opcional) e o que pedir. Ficam guardados no sistema do estabelecimento.</p>
        )}
        <p><b>Dados técnicos:</b> ao abrir o cardápio, os servidores podem registar o endereço IP, a data e o tipo de navegador, para o serviço funcionar em segurança.</p>
        <p>Não escreva nas observações mais do que o necessário, em especial informações de saúde.</p>
      </section>

      <section>
        <h2>Para que servem e com que fundamento</h2>
        <ul>
          <li>Receber, preparar e entregar o pedido e contactar sobre ele: execução do pedido que fez.</li>
          <li>Faturação e outras obrigações do estabelecimento: cumprimento da lei.</li>
          <li>Segurança e funcionamento do serviço: interesse legítimo.</li>
        </ul>
        <p>Os dados não são vendidos nem usados para publicidade.</p>
      </section>

      <section>
        <h2>Quem os recebe</h2>
        <ul>
          <li>A equipa do estabelecimento{mesa ? "; os outros convidados aprovados da mesma mesa veem o seu nome e os pedidos" : ""}.</li>
          {encomendas && <li>O WhatsApp (Meta), por onde segue a mensagem, com a sua <Externa href="https://www.whatsapp.com/legal/privacy-policy-eea">própria política de privacidade</Externa>.</li>}
          <li>Os fornecedores técnicos do sistema: Supabase (base de dados, em servidores na União Europeia) e Vercel (alojamento do site). Se houver tratamento fora do Espaço Económico Europeu, faz-se com as garantias previstas na lei.</li>
        </ul>
      </section>

      <section>
        <h2>Durante quanto tempo</h2>
        {encomendas && <p>A mensagem da encomenda fica no WhatsApp do estabelecimento durante o tempo necessário para tratar o pedido e cumprir as obrigações legais.</p>}
        {mesa && <p>Os dados dos pedidos à mesa ficam no sistema enquanto o estabelecimento usar o serviço, ou até pedir que sejam apagados, salvo o que a lei obrigue a guardar.</p>}
      </section>

      <section>
        <h2>O que fica no seu aparelho</h2>
        <p>Para não ter de escrever tudo outra vez, o seu navegador guarda o saco e os dados que preencheu. Não são usados cookies de publicidade nem de estatística.</p>
        {encomendas && <ApagarDoAparelho />}
      </section>

      <section>
        <h2>Os seus direitos ({lei})</h2>
        <p>Pode pedir para aceder, corrigir ou apagar os seus dados, limitar ou opor-se ao tratamento e receber uma cópia, usando os contactos do estabelecimento indicados acima. Pode também apresentar reclamação à {eur ? <Externa href="https://www.cnpd.pt">Comissão Nacional de Proteção de Dados (CNPD)</Externa> : <Externa href="https://www.gov.br/anpd">Autoridade Nacional de Proteção de Dados (ANPD)</Externa>}.</p>
      </section>
    </Pagina>
  );
}

export function Termos() {
  const { base, temModulo } = useLoja();
  const est = useDB().establishment;
  const eur = est.currency === "EUR";
  const encomendas = temModulo("whatsapp");
  const mesa = temModulo("mesa");
  return (
    <Pagina titulo="Termos de utilização">
      <section>
        <h2>Quem vende</h2>
        <p>Os produtos são vendidos e entregues pelo estabelecimento:</p>
        <Loja />
        <p>O sistema Cardápio inteligente só fornece o cardápio digital. Não vende os produtos e não recebe pagamentos.</p>
      </section>

      <section>
        <h2>Pedidos</h2>
        {encomendas && <p><b>Pelo WhatsApp:</b> o pedido só chega ao estabelecimento quando envia a mensagem, e fica aceite quando o estabelecimento o confirmar.</p>}
        {mesa && <p><b>À mesa:</b> o pedido é feito depois de a equipa o aceitar na mesa e segue para preparação.</p>}
        <p>Os tempos indicados são estimativas. Para alterar ou cancelar um pedido, fale com o estabelecimento o mais cedo possível. Nos alimentos preparados na hora ou que se estragam depressa, a lei não dá o direito de livre resolução.</p>
      </section>

      <section>
        <h2>Preços e pagamento</h2>
        <p>Os preços{encomendas ? ", a taxa de entrega e o pedido mínimo" : ""} são definidos pelo estabelecimento e mostrados antes de enviar o pedido. O pagamento é feito diretamente ao estabelecimento.</p>
      </section>

      <section>
        <h2>Alergénios</h2>
        <p>A informação sobre os produtos é da responsabilidade do estabelecimento. Se tem alguma alergia ou intolerância, confirme com a equipa antes de pedir.</p>
      </section>

      <section>
        <h2>Reclamações</h2>
        <p>Fale primeiro com o estabelecimento.{eur && <> Pode também usar o <Externa href="https://www.livroreclamacoes.pt">Livro de Reclamações eletrónico</Externa> ou recorrer a uma entidade de resolução alternativa de litígios de consumo, listada no <Externa href="https://www.consumidor.gov.pt">Portal do Consumidor</Externa>.</>}</p>
      </section>

      <section>
        <h2>Dados pessoais</h2>
        <p>Veja a <Link href={`${base}/privacidade`}>política de privacidade</Link>.</p>
      </section>
    </Pagina>
  );
}
