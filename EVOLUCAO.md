# Evolução do sistema

Registo vivo do projeto. Serve para sabermos, a qualquer momento, **o que existe, o que foi decidido, o que falta e o que mudou**. Atualizar sempre que algo for decidido, construído ou alterado.

**Como usar**
- Mudou algo no código ou no banco? Acrescente uma entrada em [Registo de alterações](#registo-de-alterações) (a mais recente em cima).
- Decidiu algo? Passe-o para [Decisões](#decisões) e tire-o de [Pendências](#pendências).
- Concluiu um passo? Marque `[x]` no [Roteiro](#roteiro).
- Mexeu no banco? Guarde o SQL em `supabase/` e anote o nome do ficheiro na entrada.

Última atualização: 2026-12-04

---

## Onde estamos (2026-12-03): ler primeiro

### Publicado no site real (`main`)
- Fundações 1.1 a 1.5 e 1.8: planos e módulos, lista de lojas com assinatura, fotos, perfil, opções e alergénios, preço no servidor.
- Tela da cozinha com código por pessoa; venda ao balcão (categoria "Balcão"); forma de pagamento, conta dividida e Caixa do dia (o sistema não processa pagamentos).
- Migrações aplicadas no banco real, com cópia anterior no esquema `bkp_20261203`.
- **Plano 1, passos 2.1 a 2.6 e 2.9** (pull request #18, 2026-12-03): cardápio de encomendas pelo WhatsApp, link, QR e cartaz. Sem SQL novo. Cópia anterior do banco real no esquema `bkp_20261203_plano1`.
- Privacidade e termos por loja (pull request #20).
- Mudar a moeda de uma loja no `/admin` e acerto do cartão do plano (pull request #21, 2026-12-04). Sem SQL novo. Cópias anteriores do banco real nos esquemas `bkp_20261203_moeda_admin` e `bkp_20261204_moeda_admin`. Confirmado no site real em 2026-12-04: a demo `hamburgueria-do-ze` passou para Real, o histórico registou a mudança e um pedido pelo WhatsApp saiu em R$, com Pix e textos do Brasil. A demo ficou em Real.
- Administração com as lojas ao lado e Euro como moeda inicial em "Nova loja" (pull request #19). `hamburger-ze` está em euros, no plano WhatsApp; falta o WhatsApp português dela.

- **Por publicar:** branch `teste-gratis-30-dias`, em pré-visualização (30 dias grátis e preço sugerido em euros e em reais em "Nova loja"). Falta o Ricardo testar e confirmar "sobe para o site" (abrir pull request, cópia do banco real, `verificar` verde).
- **Preços (Portugal):** WhatsApp 29,90 €, Delivery completo 39,90 € (por construir, não vender ainda), Mesa 49,90 €; 30 dias grátis. **Preços (Brasil):** WhatsApp R$ 97, Delivery completo R$ 149 (por construir), Mesa R$ 199.

### O que falta

**Depois de publicar o Plano 1**
- [x] Testado na pré-visualização, no telemóvel (2026-12-03): oferta do dia; pedido com recolha e com entrega num WhatsApp verdadeiro (pedido mínimo e taxa); produto com opções e observação; "Fechar agora"; link e QR. A secção "Mais pedidos" não foi confirmada à parte.
- [x] Pull request #18 com os testes verdes, junto à `main`.
- [ ] Escolher o plano de cada loja no `/admin` e preencher o perfil.

**Resto do Plano 1**
- [ ] 2.7 cupões (o modelo de referência tem o campo no saco)
- [ ] 2.8 estatísticas estimadas
- [ ] 2.10 pré-visualização ao partilhar e instalação no telemóvel (PWA)
- [ ] 2.11 rodapé e canal de vendas ("Quero uma app igual a esta" é só da página de apresentação, não das lojas)
- [ ] 2.12 menu do dono no Plano 1
- [ ] Marco A: piloto com 3 lojas

**Depois**
- [ ] Fase 3, Plano 2 (delivery completo): 3.1 a 3.11
- [ ] Fase 4: 4.1, 4.3, 4.4 e 4.6
- [ ] 1.6 privacidade e termos (publicado no pull request #20; falta rever o texto com apoio jurídico); 1.7 nova entrada da loja
- [ ] 0.3b serviço de registo de erros
- [ ] Fase 5 (cadastro e mensalidade com Stripe) e Fase 6 (lançamento)

**Arrumações**
- [ ] Vercel: `SUPABASE_SERVICE_ROLE_KEY` de Preview como **Secret**
- [ ] Fechar o pull request #9 (o conteúdo já está publicado)
- [ ] Apagar os esquemas `bkp_20261203`, `bkp_20261203_plano1`, `bkp_20261203_moeda`, `bkp_20261203_moeda_demo`, `bkp_20261203_admin`, `bkp_20261203_privacidade`, `bkp_20261203_moeda_admin`, `bkp_20261204_moeda_admin` e `bkp_20261204_aviso` quando já não forem precisos (pedir OK)

### Como trabalhamos
- "Sobe para teste" = commit e push da branch (pré-visualização). "Sobe para o site" = merge na `main`, só com confirmação. Ver [docs/AMBIENTES.md](docs/AMBIENTES.md).
- O cardápio de delivery segue o modelo de referência; não inventar desenho novo.
- Testes: libertar a porta 3000, apagar `.next-test`, `npx playwright test`, conferir que `tsconfig.json` não mudou, apagar `.next` e voltar a correr `npm run dev`.

---

## O produto

SaaS de cardápio digital para restaurantes, bares e lanchonetes. O Ricardo fornece o software e cobra só a **mensalidade** ao lojista. Os pedidos e o dinheiro deles são entre a loja e os clientes dela: não há comissão nem pagamento de pedidos dentro do sistema.

Stack: Next.js 14, TypeScript, Supabase (banco, login, tempo real). Repositório: https://github.com/ricardosantosmaywan-cell/cardapio-inteligente

### Planos

| Plano | Nome | O que o lojista recebe |
|---|---|---|
| 1 | Delivery para WhatsApp | Cardápio público com sacola; o pedido é enviado formatado para o WhatsApp da loja. O pedido não fica no sistema. |
| 2 | Delivery completo | Tudo do Plano 1, mais pedidos gravados, quadro com som, acompanhamento do cliente, tela do entregador com código de confirmação, zonas e taxas, painel de vendas. |
| 3 | Pedido à mesa | O que já existe: QR por mesa, aprovação, garçom, conta. |

Cada loja tem uma lista de **módulos** (`whatsapp`, `delivery`, `mesa`). O plano pago define a lista e o servidor recusa o que não estiver nela. Combinações (como um combo 2+3) são só configuração.

### Endereço da loja

Hoje: `/l/<slug>`. O slug tem 3 a 40 caracteres (minúsculas, números e hífen) e não muda depois de criado. Proposta: endereço curto sem `/l/` (`dominio/nome-da-loja`), bloqueando nomes reservados (`admin`, `api`, `planos`, `cadastro`, `login`…).

---

## Estado atual do código

Verificado em 2026-12-01, a partir do repositório clonado.

**Existe e funciona (pedido à mesa)**
- Várias lojas, cada uma em `/l/<slug>`. O `/admin` cria, suspende e reativa lojas, e define o limite de mesas.
- Cliente à mesa: lê o QR, informa o nome, espera aprovação, vê o cardápio, pede, chama o garçom e pede a conta.
- Garçom: mesas, aprovação de convidados, pedidos novos com aviso sonoro, entrega item a item, esgotados, fechar mesa.
- Dono: produtos, categorias, ofertas por dia e horário, mesas e QR, equipa (garçons), relatório simples.
- Login real (Supabase Auth) com papéis `dono`, `garcom` e `super_admins`.
- Segurança: o cliente à mesa nunca lê nem escreve o estado da loja; age por funções no servidor que validam o QR e uma chave secreta e calculam os preços. O garçom não altera cardápio, preços nem o número de mesas.
- Modo local (sem Supabase): funciona com localStorage e a loja `demo`.

**Não existe ainda**
- Delivery (sacola pública, endereço, taxa, quadro de pedidos, acompanhamento, entregador).
- Cadastro próprio, ficha e pagamento da mensalidade. (Plano por loja, módulos e limite de garçons já existem desde o passo 1.1; falta ligar os planos ao pagamento.)
- Opções e adicionais por produto, alergénios, perfil da loja (logo, horários, WhatsApp), cupões.
- Texto de privacidade (hoje é um espaço reservado).

**Limites conhecidos**
- Todo o estado da loja (mesas, sessões, clientes, pedidos, cardápio) fica numa única linha JSON (`app_state`), regravada inteira a cada ação e que só cresce.
- As fotos ficam dentro desse JSON (data URL) e viajam também no cardápio público, relido a cada 8 s pelos clientes.
- O relatório mostra só pedidos por dia, mesas e mais pedidos, sem filtro de datas nem faturamento do período, e é calculado no navegador.
- Testes automáticos só cobrem o essencial da mesa, do dono e das permissões em modo local (`npm run test:e2e`). Nada testa ainda o caminho com Supabase real.

**Estrutura útil**
- `src/lib/store.ts`: estado da loja, Supabase e modo local.
- `src/lib/mesa.ts`: ações do cliente à mesa por funções no servidor.
- `supabase/schema-multiloja.sql`: esquema completo (lojas, membros, `app_state`, `cardapio_publico`, funções do cliente).
- `src/app/api/admin/lojas/`: criação e gestão de lojas (usa a chave de serviço, só no servidor).
- `src/app/l/[slug]/dono/layout.tsx`: menu do dono.

---

## Decisões

| Data | Decisão | Porquê |
|---|---|---|
| 2026-12-01 | Três planos: 1 Delivery WhatsApp, 2 Delivery completo, 3 Mesa | Escada de preços: entrada barata, intermediário e completo |
| 2026-12-01 | Controlo por módulos por loja, conferido no servidor | Permite qualquer combinação sem reescrever |
| 2026-12-01 | O Ricardo cobra só a mensalidade. Sem Pix ou pagamento online de pedidos e sem comissão | O pedido é entre a loja e o cliente dela; o Ricardo só fornece o software |
| 2026-12-01 | Pedidos do delivery em tabelas próprias, não no JSON da loja | O JSON não escala com o volume de um delivery |
| 2026-12-01 | Cardápio do delivery inspirado em https://pedido.appfood.pt | Fluxo simples já validado |
| 2026-12-01 | Stripe como meio de pagamento da mensalidade (a confirmar métodos locais) | Assinaturas, portal do cliente e avisos automáticos prontos |
| 2026-12-01 | Faixa de entrada do Plano 3: **5 mesas e 2 garçons** | Mesas são o limite principal de custo; 2 garçons cobre turnos e picos e custa quase nada (é só uma conta de login) |
| 2026-12-01 | O dono assina e entra sozinho: criação automática da loja depois do pagamento (Fase 5). O `/admin` manual serve só para testes e lojas piloto | A pergunta de aprovação manual do Ricardo ficou em aberto, ver Pendências |
| 2026-12-04 | Preços: **Plano 1 Delivery WhatsApp 29,90 €**, **Plano 2 Delivery completo 39,90 €**, **Plano 3 Pedido à mesa 49,90 €** (por mês, a confirmar; **só Portugal**, o Brasil fica sem preço fixo por agora). **30 dias grátis a partir da data de entrada** | Decisão do Ricardo |
| 2026-12-04 | Preços no **Brasil**: **Delivery WhatsApp R$ 97**, **Delivery completo R$ 149**, **Pedido à mesa R$ 199** (por mês). Substitui o "Brasil sem preço fixo" | Decisão do Ricardo |

## Pendências

- Aprovação manual do Ricardo ao assinar, ou automático total? (recomendação: automático)
- Faixas acima da entrada do Plano 3 (sugestão: 10 mesas e 4 garçons; 20 mesas e 8 garçons) e os preços dessas faixas.
- Mercado inicial: Portugal, Brasil ou os dois? (A referência é portuguesa; o código está preparado para o Brasil e aceita euro por loja.)
- País da empresa ou conta que recebe no Stripe, e se Pix ou MB Way funcionam em assinatura recorrente.
- Fatura ou nota legal da mensalidade (ver com o contabilista).
- O Plano 3 inclui delivery, ou existe um combo 2+3?
- Endereço curto sem `/l/` ou manter `/l/`?
- Mensal versus anual; preço de um combo com Delivery e Mesa; faixas acima de 5 mesas e 2 garçons no Plano 3.
- Domínio final.
- Cadastro mínimo (nome, WhatsApp, horário) ou ficha completa de uma vez?

---

## Plano de ação (ordem de construção)

A ordem em que vamos construir. Marcar `[x]` quando o passo estiver feito **e verificado**. Os números remetem ao [Roteiro](#roteiro).

**Fase 0: antes de mexer no código**
- [x] 1. 0.1 Ambientes de teste e produção (Supabase e Vercel). Guia em [docs/AMBIENTES.md](docs/AMBIENTES.md)
  - [x] 1a. Supabase de teste (`appfood-teste`): esquema aplicado, administrador e loja `maltafood` criados e verificados
  - [x] 1b. Vercel com pré-visualização por branch, ligada ao banco de teste (2026-12-03)
  - [x] 1c. Banco de produção: o projeto `cardapio-tasca-do-largo`, já em uso
- [x] 2. 0.2 Testes automáticos da mesa (6 testes a passar; CI no GitHub Actions por ativar ao enviar a branch)
- [ ] 3. 0.3 Registo de erros: código pronto (3a, feito); falta ligar um serviço de erros (3b, precisa de conta)
  - [x] 3a. Captura de erros e ecrã de erro amigável
  - [ ] 3b. Ligar Sentry (ou outro) dentro de `src/lib/erros.ts`

**Fase 1: fundações**
- [x] 4. 1.1 Plano e módulos por loja (feito na branch `fase-1-1-planos`, em pull request)
- [x] 5. 1.8 Lista de lojas com datas da assinatura (feito na branch `fase-1-8-lista-lojas`, em pull request)
- [x] 6. 1.2 Fotos no armazenamento de imagens (feito na branch `fase-1-2-fotos`, em pull request)
- [x] 7. 1.3 Perfil da loja (feito na branch `fase-1-3-perfil-loja`, em pull request)
- [x] 8. 1.4 Produto com opções e alergénios (feito na branch `fase-1-4-opcoes-produto`, em pull request)
- [x] 9. 1.5 Preço com opções no servidor (feito na branch `fase-1-5-preco-servidor`, em pull request)
- [ ] 10. 1.6 Privacidade e termos (pode correr em paralelo)
- [ ] 11. 1.7 Nova entrada da loja

**Depois:** Fase 2, Plano 1 (WhatsApp), o primeiro produto vendável.

**Precisa do Ricardo:** projeto Supabase de teste e conta Vercel (0.1); mercado inicial, Portugal ou Brasil (1.3); endereço curto ou com `/l/` (1.7).

---

## Pedido: entrada na cozinha por código curto (2026-12-03, publicado)

Pedido do Ricardo: em vez de e-mail e senha, cada pessoa da cozinha entra com um código curto e vê-se quem está de serviço. Exemplo: "está a Maria (2345); a Maria sai e entra o Paulo (2212)".

Como ficou:
- O dono cria cada pessoa com **nome e código de 4 dígitos** (sem e-mail); pode trocar o código ou desativar a pessoa.
- O **tablet da cozinha é autorizado uma vez** pelo dono. Os códigos só funcionam em tablets autorizados.
- Ecrã "Quem está na cozinha?"; depois mostra o nome e o botão "Trocar de pessoa".
- Cada "pronto" fica registado com o nome; o dono vê os turnos (quem, desde quando, até quando).
- Segurança: códigos guardados cifrados, únicos por loja, bloqueio após várias tentativas erradas, tudo conferido no servidor.

Os acessos de cozinha com e-mail e senha continuam a funcionar.

---

## Pedido: venda ao balcão (2026-12-03, publicado)

Decisão do Ricardo: o balcão é para quem passa pouco tempo (uma imperial, tabaco). Não abre mesa, não precisa de cardápio no telemóvel, o funcionário atende e finaliza logo, e **nunca vai para a cozinha**. Quem quer algo da cozinha abre uma mesa.

Como ficou:
- O dono liga em **Equipe › Venda ao balcão**. Ao ligar, é criada a categoria **Balcão** (não passa pela cozinha). O cardápio da mesa deixou de mostrar categorias sem produtos.
- No ecrã das mesas, botão **Venda ao balcão**: tocar nos produtos e **Finalizar**. Dá para anular uma venda enganada.
- Com a tela da cozinha ligada, só se vende ao balcão o que não passa pela cozinha. Decide a categoria e, em cada produto, o campo **Cozinha** pode mudar isso (coxinhas e pastéis de nata já prontos dentro de "Lanches"). Sem cozinha, todos os produtos. Em Produtos, os menus de categorias vêm separados entre cozinha e balcão.
- O pagamento é fora do sistema: marca-se só a forma, e esse toque finaliza a venda. As vendas aparecem no relatório (Balcão por dia e Caixa do dia).

---

## Decisão: o sistema não processa pagamentos (2026-12-03)

É um sistema de gestão. O garçom recebe o valor, marca a forma (MB Way, Multibanco, Numerário, Transferência) e fecha a mesa; no balcão é igual. Publicado em 2026-12-03, junto com a **Caixa do dia** no relatório. A conta de uma mesa pode ser dividida por várias formas (o balcão mantém um só toque).

## Roteiro

Tamanhos relativos: P pequeno, M médio, G grande. Documento detalhado (com ficheiros a mexer e critério de pronto): https://claude.ai/artifact/1pYbasqvxRaAEtQ2M9SUBG

### Fase 0 · Preparação
- [x] 0.1 Ambientes de teste e produção (Supabase e Vercel) (P): ver `docs/AMBIENTES.md`
- [x] 0.2 Testes de fumaça da mesa com Playwright e CI (M)
- [ ] 0.3 Registo de erros (P): captura e ecrã de erro feitos; falta ligar o serviço (Sentry)

### Fase 1 · Fundações comuns
- [x] 1.1 Plano e módulos por loja, bloqueio no servidor (M). Feito, ver Registo de alterações. Inclui `limite_garcons` (entrada: 2) com verificação na API da Equipe, hoje inexistente; `limite_mesas` já existe (entrada: 5)
- [x] 1.2 Fotos no armazenamento de imagens (M). Feito, ver Registo de alterações.
- [x] 1.3 Perfil da loja: logo, capa, cor, horários, WhatsApp, taxas (M). Feito, ver Registo de alterações.
- [x] 1.4 Produto com opções, alergénios e destaque (G). Feito, ver Registo de alterações.
- [x] 1.5 Preço com opções calculado no servidor (M). Feito, ver Registo de alterações.
- [ ] 1.6 Privacidade e termos (P)
- [ ] 1.7 Nova entrada da loja (P)
- [x] 1.8 Lista de lojas no `/admin` com data da assinatura, dia do vencimento, próximo vencimento, valor e dias em atraso (preenchidos à mão até haver Stripe); filtros, destaque de quem vence em 7 dias; ficha da loja com contacto, notas e histórico (M). Feito, ver Registo de alterações.

### Fase 2 · Plano 1 (WhatsApp)
- [x] 2.1 Cabeçalho e faixa de estado (P): publicado em 2026-12-03
- [x] 2.2 Navegação do cardápio (M): publicado em 2026-12-03
- [x] 2.3 Folha do produto (M): publicado em 2026-12-03
- [x] 2.4 Sacola (P): publicado em 2026-12-03
- [x] 2.5 Checkout (M): publicado em 2026-12-03
- [x] 2.6 Envio pelo WhatsApp (P): publicado em 2026-12-03
- [ ] 2.7 Cupões (P)
- [ ] 2.8 Estatísticas estimadas (M)
- [x] 2.9 Divulgar: link, QR e cartaz (P): publicado em 2026-12-03
- [ ] 2.10 Pré-visualização ao partilhar e PWA (P)
- [ ] 2.11 Rodapé e canal de vendas (P)
- [ ] 2.12 Menu do dono no Plano 1 (P)
- [ ] **Marco A:** piloto do Plano 1 com 3 lojas

### Fase 3 · Plano 2 (Delivery completo)
- [ ] 3.1 Tabelas de pedidos (M)
- [ ] 3.2 Criar pedido no servidor (M)
- [ ] 3.3 Acompanhamento do cliente (M)
- [ ] 3.4 Quadro de pedidos (G)
- [ ] 3.5 Mensagens prontas ao cliente (P)
- [ ] 3.6 Zonas e taxas (M)
- [ ] 3.7 Tela do entregador com código (G)
- [ ] 3.8 Equipa do Plano 2 (P)
- [ ] 3.9 Painel de vendas (G)
- [ ] 3.10 Clientes (M)
- [ ] 3.11 Mais pedidos automático (P)
- [ ] **Marco B:** piloto do Plano 2 com 2 lojas

### Fase 4 · Plano 3 (Mesa)
- [ ] 4.1 Pedidos da mesa fora do JSON (M)
- [x] 4.2 Fechar a mesa com a forma de pagamento (M): forma, divisão da conta e caixa do dia
- [ ] 4.3 Opções no pedido à mesa (M): a escolha simples já foi feita no 1.5; falta a folha completa do produto (partilhada com o 2.3)
- [ ] 4.4 Relatório unificado (P)
- [x] 4.5 Tela de cozinha (M): junta ao trabalho novo e com código por pessoa (publicado em 2026-12-03)
- [ ] 4.6 Combo Delivery + Mesa (P)

### Fase 5 · Cadastro e cobrança da mensalidade
- [ ] 5.1 Página de planos (M)
- [ ] 5.2 Cadastro e ficha (M)
- [ ] 5.3 Pagamento e ativação automática (Stripe) (G)
- [ ] 5.4 Estados da assinatura (M)
- [ ] 5.5 Mudar de plano, faturas e portal (M)
- [ ] 5.6 Primeiros passos guiados (P)
- [ ] 5.7 `/admin` v2 (gestão e suporte): visão geral com MRR e "precisa de atenção"; datas vindas do Stripe (assinou em, vencimento, próximo, último pagamento, valor, ciclo, atraso); faturas e atalho ao Stripe; mudar plano, cortesia, suspender; nova senha, reenvio de acesso, erros da loja; "ver como o dono" com registo de acesso; origem do cadastro (G)
- [ ] 5.8 E-mails automáticos (P)

### Fase 6 · Lançamento
- [ ] 6.1 Testes de ponta a ponta e de carga (M)
- [ ] 6.2 Revisão de segurança (M)
- [ ] 6.3 Domínio e marca (P)
- [ ] 6.4 Preços e textos legais (P)
- [ ] 6.5 Piloto pago e abertura do cadastro (P)

---

## Banco de dados

**Hoje:** `lojas`, `membros`, `super_admins`, `app_state`, `cardapio_publico` (ver `supabase/schema-multiloja.sql`).

**Planeado**

| Tabela | Fase | Para quê |
|---|---|---|
| `lojas` (colunas novas) | 1 | plano, módulos, país, limite de garçons, estado da assinatura, fim do teste, origem |
| `eventos_loja` | 2 | visitas e envios ao WhatsApp, para as estatísticas estimadas |
| `cupoes` | 2 | códigos de desconto |
| `zonas_entrega` | 3 | taxa, mínimo e tempo por zona |
| `clientes` | 3 | clientes da loja, com consentimento |
| `pedidos`, `pedido_itens`, `pedido_eventos` | 3 | pedidos com preço congelado e histórico de estados |
| `fichas` | 5 | dados cadastrais do lojista e aceite dos termos |
| `lojas` (assinatura e contacto) | 1 | **feito**: assinatura_inicio, assinatura_dia, assinatura_vence, assinatura_valor, assinatura_ciclo, contacto_nome, contacto_telefone. Preenchidos à mão no `/admin` até haver Stripe. Colunas privadas: visitantes e donos não as leem |
| `lojas_notas`, `lojas_historico` | 1 | **feito**: notas internas do Ricardo e registo de quem mudou plano, limites, datas, contacto ou estado. O histórico não se altera nem se apaga |
| `assinaturas`, `faturas` | 5 | espelho do que o Stripe informa: data da assinatura, dia e próximo vencimento, último pagamento, valor, ciclo, tentativas falhadas, cortesia |

Regra: preço, plano e disponibilidade são sempre conferidos no servidor.

---

## Registo de alterações

Formato: data, o que mudou, onde, e se houve SQL.

### 2026-12-03 · Passo 1.6: privacidade e termos (pull request #20, publicado nesse dia)
- Páginas `/l/<slug>/privacidade` e `/l/<slug>/termos`, com ligações no rodapé do cardápio, no saco e na entrada da mesa; Livro de Reclamações nas lojas em euros; botão para apagar os dados do aparelho.
- Perfil: campos novos (nome legal, NIF, e-mail de privacidade), opcionais e públicos. Sem SQL.
- **Erro corrigido:** salvar o Perfil apagava as definições da cozinha e do balcão. Nenhuma loja real tinha perdido dados quando se verificou; publicado e verificado no site real.
- **Falta:** confirmar o texto com alguém da área jurídica; os termos entre a plataforma e o lojista (contrato e tratamento de dados) ainda não existem; não há eliminação automática dos dados da mesa.

### 2026-12-03 · Administração com as lojas ao lado (pull request #19, publicado nesse dia)
- `/admin` redesenhado no modelo do painel da Vercel, com as cores do sistema: lista de lojas à esquerda (pesquisa, filtros e ordem) e, ao escolher uma, as informações ao centro (ações, plano, uso, assinatura, contacto, notas e histórico). Substitui a tabela e a janela "Ficha".
- A loja escolhida fica no endereço (`/admin#loja`). No telemóvel aparece primeiro o resumo e a lista, depois só a loja escolhida. Sem SQL.

### 2026-12-03 · Euro como escolha inicial em "Nova loja" (pull request #19, publicado nesse dia)
- No `/admin`, a moeda de uma loja nova vem em **Euro (€)**; o Real continua disponível. Sem SQL.

### 2026-12-03 · Portugal primeiro; `hamburger-ze` convertida para euro
- **Decisão:** o sistema atua agora em Portugal; o Brasil vem depois.
- **Banco real:** `hamburger-ze` passou de BRL/BR para EUR/PT (`lojas` e `app_state`; a cópia pública sincronizou). Os valores não foram convertidos. Cópia anterior no esquema `bkp_20261203_moeda`.
- **Banco real:** a demo `hamburgueria-do-ze` (agora no plano WhatsApp) também passou de BRL/BR para EUR/PT. Os valores não foram convertidos. Cópia anterior no esquema `bkp_20261203_moeda_demo`.
- **Publicado em 2026-12-04 (pull request #21):** o `/admin` passa a mudar a moeda (e o país) de uma loja, sem converter valores; o texto do plano deixa de encostar à borda do cartão; o histórico atualiza-se logo depois de mudar plano, estado ou moeda. Sem SQL novo.
- **Publicado em 2026-12-04 (pull request #22):** o Perfil da loja avisa quando o WhatsApp guardado é de um país diferente do da moeda (os pedidos continuam a ir para ele até ser trocado). Sem SQL novo.
- **Em teste, branch `teste-gratis-30-dias`:** em "Nova loja", o primeiro vencimento fica a 30 dias da entrada; em euros o valor vem sugerido por plano (preços de Portugal); em reais fica vazio, porque o preço do Brasil ainda não está decidido (o Ricardo quer sentir o mercado primeiro). Sem SQL novo.
- **Mais tarde no mesmo dia:** com os preços do Brasil decididos, o valor passa a vir sugerido também em reais (97, 149 e 199).
- **Também na mesma branch:** botão "Dados a pedir ao cliente" no `/admin` ("Nova loja", "Loja criada" e ficha), com a lista ajustada ao plano e ao país e "Copiar lista"; documento [docs/DOCUMENTACAO-CLIENTE.md](docs/DOCUMENTACAO-CLIENTE.md).
- **Verificado:** o cardápio no site real mostra euros e textos de Portugal; os produtos e o resto dos dados ficaram iguais.
- **Falta:** trocar o WhatsApp da loja, que ainda é um número do Brasil.

### 2026-12-03 · Plano 1 publicado no site real
- Pull request #18 junto à `main` (commit `cde7f07`); publicação na Vercel concluída com sucesso.
- Antes: cópia do banco real no esquema `bkp_20261203_plano1`, com contagem de linhas conferida. Sem migração.
- Verificado no site real: as páginas principais respondem, `/l/main` carrega a loja e `/l/main/pedir` diz que as encomendas não estão ativas (loja só com Mesa), sem erros na consola. Falta experimentar um pedido numa loja real com WhatsApp.

### 2026-12-03 · Plano 1 testado no telemóvel
- **Feito na pré-visualização:** oferta do dia, pedidos com recolha e com entrega, pedido mínimo e taxa, produto com opções e observação, "Fechar agora", link e QR. Não apareceu nenhum erro do sistema.
- **Onde houve dúvidas** (melhorias a decidir, nada alterado no código):
  - a oferta nova vem com o horário 12:00–15:00 e fica escondida fora dele;
  - alterações no produto e no perfil só valem depois de salvar ("Fechar agora" incluído);
  - um artigo antigo no saco, cujas opções mudaram, aparece como "Já não disponível";
  - a morada de entrega é um campo livre e aceita um texto incompleto.

### 2026-12-03 · Pré-visualização separada do banco real (0.1 fechado)
- **Problema:** as pré-visualizações da Vercel usavam o banco **real**.
- **Ação:** na Vercel, as variáveis passaram a ter valores separados para Production (real) e Preview (`appfood-teste`). Branch `plano-1-whatsapp` enviada ao GitHub e recompilada (commit vazio `06e2cc1`).
- **Verificado:** a pré-visualização chama o Supabase de teste, a loja `maltafood` abre lá e no telemóvel. A `main` e o site real não mudaram.
- **Falta:** a chave de serviço de Preview como **Secret**; experimentar um pedido real pelo WhatsApp. Ambientes e regras em [docs/AMBIENTES.md](docs/AMBIENTES.md).

### 2026-12-03 · Plano 1, encomendas pelo WhatsApp (branch `plano-1-whatsapp`, publicado nesse dia)
- **Cardápio** (`/l/<slug>` nas lojas só com WhatsApp; `/l/<slug>/pedir` em qualquer loja com o módulo): capa, logo, aberta ou fechada, morada, entrega e levantamento, pesquisa, categorias, ofertas, mais pedidos.
- **Desenho:** igual ao modelo de referência https://pedido.appfood.pt (fonte Onest, faixa de estado em 4 colunas, destaque, filtros por categoria, carrossel de mais pedidos, folha do produto e saco numa só folha). A cor principal é a de cada loja. Ainda sem o campo de cupão (passo 2.7).
- **Pedido:** produto com opções e observação, saco guardado no telemóvel, entrega ou recolha, dados do cliente, forma de pagamento (e troco), taxa e pedido mínimo.
- **Envio:** mensagem pronta no WhatsApp da loja. O pedido **não é guardado** no sistema. Loja fechada, sem número ou produto esgotado não deixam enviar.
- **Divulgar:** no Perfil da loja e em **Link e QR do cardápio**, o dono copia, abre ou partilha o endereço, baixa o QR e imprime um cartaz.
- **SQL:** nenhum.
- **Verificado:** 92 testes no navegador (modo local) e capturas em tamanho de telemóvel, comparadas com a referência.

### 2026-12-03 · Venda rápida ao balcão (branch `juntar-cozinha`, publicado nesse dia)
- Ecrã `/l/<slug>/garcom/balcao`, interruptor em Equipe e quadro no relatório. As vendas ficam em `vendas`, à parte dos pedidos das mesas. A marca "Cozinha" por produto mudou a função `item_cozinha` em `migracao-cozinha.sql` (já aplicada no `appfood-teste`).
- Verificado: 84 testes no navegador (modo local). Falta experimentar ligado ao Supabase, com o login do Ricardo.

### 2026-12-03 · Cozinha junta ao trabalho novo, com código por pessoa (branch `juntar-cozinha`, publicado nesse dia)
- **Junção:** a tela da cozinha e o aviso de privacidade (PRs #8 e #9) juntos aos passos 1.1 a 1.5. A cozinha faz parte dos planos com mesas, vê as opções escolhidas (sem preços) e as fotos usam uma só implementação, com o botão "Mover fotos para o armazenamento".
- **Código por pessoa:** o dono cria pessoas (nome e 4 números) em Equipe e autoriza o tablet; no tablet entra-se pelo código, com "Trocar de pessoa". Cada "pronto" fica com o nome; o dono vê os turnos. 5 erros fazem esperar 5 minutos; turno esquecido fecha ao fim de 16 horas.
- **SQL:** `migracao-cozinha.sql` e `migracao-cozinha-codigo.sql` (substituem `cozinha.sql`, `cozinha-v2.sql` e `fotos-storage.sql`). O limite de ficheiro das fotos passou a 2 MB, como no site real.
- **Verificado:** 82 testes no navegador (modo local) e compilação de produção; no `appfood-teste`, pedido com opções até "pronto" com o nome, código errado, chave inventada e recusa de acesso às tabelas e à gestão sem login (os dados de teste foram apagados no fim).
- **Não verificado:** os ecrãs do dono e do tablet ligados ao Supabase (precisam do login do Ricardo).
- **Site real:** nada mudou. Antes de publicar: cópia de segurança do banco real e, por esta ordem, `migracao-planos`, `migracao-assinaturas`, `migracao-fotos`, `migracao-preco-opcoes`, `migracao-cozinha` e `migracao-cozinha-codigo`.

### 2026-12-03 · Tela da cozinha publicada no site real
- **Ação:** na Vercel, **Promote to Production** do commit `c290641` (branch `cozinha-fotos-demo`, PR #9). Nova publicação de produção `GyBeNkiwg`. O banco não foi alterado (já tinha as migrações da cozinha).
- **Verificado sem login:** `/l/hamburgueria-do-ze/cozinha` responde 200, o cartão "Cozinha" aparece na entrada da Hamburgueria do Zé sem erros na consola, as outras páginas respondem e o site usa o banco real.
- **Não verificado:** a tela da cozinha por dentro (precisa de login) e um pedido a passar por ela.
- **Estado atual:** o site real corre o código da branch `cozinha-fotos-demo`, que **ainda não está na `main`**. Qualquer merge na `main` substitui-o e tira a cozinha. Próximo passo: juntar os PRs #8 e #9 ao trabalho novo, sem publicar, e testar no `appfood-teste`.

### 2026-12-03 · Site publicado reposto para a versão de 21 de novembro
- **Problema:** a `main` publica no site real (`cardapio-inteligente-sooty.vercel.app`, banco `cardapio-tasca-do-largo`). Os passos 1.1 a 1.4 foram integrados sem as migrações nesse banco, que continua só com as colunas originais.
- **Ação:** na Vercel, **Promote** da publicação de produção `75e98fc` (merge do PR #6, 21 nov). O banco não foi alterado.
- **Verificado:** o site já não tem o código novo (rotas novas dão 404), `/admin` e as lojas respondem 200, a página da Hamburgueria do Zé carrega sem erros na consola. Não foi feito login.
- **Atenção:** qualquer novo merge na `main` volta a publicar o código novo. **Não fazer merge (incluindo o #16) até:** juntar os PRs #8 (aviso de privacidade) e #9 (tela da cozinha), escrever uma migração que respeite a cozinha, testar no `appfood-teste`, fazer cópia de segurança e atualizar o banco real.
- Nota: a tela da cozinha (PR #9) só existiu como pré-visualização, nunca em produção.

### 2026-12-02 · Passo 1.5: preço com opções calculado no servidor (branch `fase-1-5-preco-servidor`, em pull request)
**Banco** (`supabase/migracao-preco-opcoes.sql`, aplicado no `appfood-teste`; correr depois de `migracao-fotos.sql`)
- `app_private.preco_linha(produto, escolhas)`: a mesma regra de `precoLinha` (mesmas mensagens), com tetos contra abuso.
- `enviar_pedido` aceita `escolhas` por linha. O ecrã **nunca** envia preços: o servidor confere mínimo e máximo, soma os extras e guarda no item o preço unitário e as opções com o preço do momento. Escolhas inválidas, opções em produto sem opções ou em oferta devolvem `opcoes_invalidas` (com a razão); uma linha má recusa o pedido inteiro.
- `estado_mesa` devolve as opções de cada item.
- **Verificado:** 19 casos de `preco_linha` idênticos aos resultados gerados pelo próprio JavaScript; 11 casos do fluxo (escolha obrigatória em falta, extra somado, preço falsificado ignorado, opção inventada, formato errado, pedido atómico, etc.).

**Ecrãs**
- Para não impedir pedidos de produtos com opção obrigatória, o 1.5 leva uma **janela de escolha** (`src/components/escolher-produto.tsx`), usada pelo **cliente à mesa** e pelo **garçom** no "Lançar pedido". Preço ao vivo, botão desativado enquanto falta uma escolha obrigatória, quantidade. É a base da folha do produto (passo 2.3).
- A sacola junta linhas com as mesmas escolhas e separa as diferentes. Pedidos mostram "Médio · + Bacon" ao cliente e ao garçom.
- Modo local usa a mesma regra de preço.
**Testes:** `tests/mesa-opcoes.spec.ts` (2 puros, 2 de ecrã). Total de 78 a passar.

**Verificado com o Supabase real** (loja temporária, já apagada): criar o produto com opções; cliente entra, é aprovado, vê o botão desativado a 8,90 €, escolhe e passa a 9,90 €, envia; o banco guarda 990 e as opções; o garçom vê "Médio · + Bacon 9,90 €".
**Não verificado:** o garçom a **lançar** um pedido com opções no Supabase real (só no modo local; no Supabase ele grava o estado com login, como antes); o login do dono; telemóvel estreito.
**Notas:** o garçom lança pedidos escrevendo o estado da loja (o desenho já existente): o preço vem da mesma regra no navegador, não da função do servidor. O delivery (Fase 3) usará só funções do servidor.

### 2026-12-02 · Passo 1.4: produtos com opções, alergénios e destaque (branch `fase-1-4-opcoes-produto`, integrada na main pelo pull request #15)
Sem migração de banco: os campos novos vivem em cada produto (JSON da loja) e chegam ao cardápio público. A regra do banco que impede o garçom de mexer em produtos (só "esgotado") cobre-os.

**Modelo** (`Product` em `src/lib/types.ts`)
- `optionGroups`: grupos de opções. Cada grupo tem `name`, `min` (1 ou mais = obrigatório), `max` (em falta = sem limite) e `options` (`name` e `price` extra em centavos). Cobre os exemplos da referência: "Ponto da carne" (obrigatório, 1 opção), "Extras" (com preço) e "Retirar" (sem custo).
- `allergens` (códigos dos 14 da UE) e `allergenNote` (texto livre) e `featured` ("Mais pedidos").

**Editor de produto** (`/dono`): grupos com nome, "Obrigatório", mínimo, máximo (vazio = sem limite) e opções com preço extra; subir, descer e remover grupos; **"Copiar grupos de outro produto"** (cópia independente, com ids novos); descrição do grupo ao vivo ("Escolha 1 opção · Obrigatório"). Alergénios: em **Portugal** a lista dos 14 (com nota opcional); no **Brasil** um campo de texto de alerta, sem lista (o plano previa só o campo; a lista legal brasileira não foi codificada). Caixa "Mais pedidos". A tabela mostra os distintivos de cada produto.
**Cliente à mesa:** vê a linha de alergénios ou o alerta de cada produto. **Ofertas:** passam a mostrar "Poupa X" (no painel do dono e para o cliente).

**Lógica pura** (`src/lib/opcoes.ts`): `validaGrupos`, `resumoGrupo`, `copiaGrupos`, `textoAlergenos` e **`precoLinha`**, a regra do preço com opções (soma o produto e os extras e recusa grupo ou opção que não existe, repetidas, e escolhas abaixo do mínimo ou acima do máximo). O passo 1.5 reimplementa-a no servidor.
**Testes:** `tests/opcoes.spec.ts` (14, lógica) e `tests/produto-opcoes.spec.ts` (6, ecrã). Total de 74 a passar.

**Verificado com o Supabase real** (Maltafood, como administrador, produto já removido): guardou grupos, extras com preço, alergénios por código e destaque; o cardápio público ficou com as mesmas opções; no banco o garçom é recusado ao mudar o preço de um extra e os alergénios, e só pode marcar esgotado.
**LIMITE (resolvido no 1.5 para a mesa):** as opções só existiam no **editor do dono**. O cliente **ainda não as pode escolher** (a folha do produto é o passo 2.3 e a mesa o 4.3), e o servidor **ainda não as usa no preço** (passo 1.5). Um produto com grupo obrigatório pede-se à mesa sem escolher nada e ao preço base. Por isso, enquanto o 1.5, o 2.3 e o 4.3 não estiverem feitos, convém não usar opções obrigatórias em lojas com cardápio à mesa em produção.
**Não verificado:** o editor com o login do **dono** (só como administrador); o editor num telemóvel estreito (a janela é larga e rola).

### 2026-12-01 · Passo 1.3: perfil da loja (branch `fase-1-3-perfil-loja`, integrada na main pelo pull request #14)
Sem migração de banco: o perfil vive em `establishment` (JSON da loja), que já chega ao cardápio público. Quem o altera é o dono (a regra do banco que impede o garçom de mexer no cardápio também o impede de mexer aqui).

**Tela `/l/<slug>/dono/perfil`** (menu do dono, em todos os planos; as secções de delivery só aparecem com os módulos `whatsapp` ou `delivery`)
- **Identidade:** logótipo (PNG, até 256 px, mantém a transparência), foto de capa (JPEG, até 1280 px), cor principal, morada e WhatsApp (por país: Portugal 9 dígitos a começar por 9; Brasil DDD + número). O nome da loja continua a ser definido pela administração.
- **Funcionamento:** "Fechar agora" (por cima do horário) e horário por dia da semana, com até 2 faixas por dia (intervalo de almoço) e faixas que atravessam a meia-noite. "Copiar para todos".
- **Entrega e recolha:** ligar cada uma, tempo estimado (mín. e máx.), taxa (grátis ou valor) e pedido mínimo. Zonas por bairro ficam para o Plano 2 (passo 3.6).
- **Pré-visualização ao vivo** do que o cliente vê: capa, logótipo, nome, morada e a faixa "Aberto até 23:00 · 30 a 45 min Entrega · 20 a 30 min Recolha · Grátis Taxa", que muda com o relógio.

**Tema por loja:** a cor principal troca as cores de destaque (botões, etiquetas, menu) em tudo o que está dentro da loja: cliente, garçom e dono. Deriva as 5 cores do tema e escolhe o texto (branco ou escuro) com mais contraste; avisa o dono quando a cor torna o texto difícil de ler. O logótipo substitui as iniciais no topo e nos ecrãs do cliente.

**Código:** `src/lib/horario.ts` (estado aberta/fechada, fuso pela moeda: euro = Lisboa, real = São Paulo, com hora de verão), `src/lib/perfil.ts` (telefone, cor, validação), `src/components/loja.tsx` (`Logo` e o tema), `src/app/l/[slug]/dono/perfil/page.tsx`. `salvarFoto` aceita tamanho e formato (PNG para logótipos). Imagens trocadas, removidas ou nunca guardadas são apagadas do armazenamento.
**Testes:** `tests/perfil.spec.ts` (19, lógica pura) e `tests/perfil-ecra.spec.ts` (5, ecrã). Total de 54 a passar.

**Verificado com o Supabase real** (loja temporária no plano Completo, já apagada): gravou WhatsApp normalizado (`351912345678`), cor, horário, entrega, recolha, morada e logótipo (PNG de 600 px virou 12 KB); o cardápio público tem os mesmos campos; o botão do cardápio público ficou `rgb(11, 110, 138)` com texto branco; o logótipo aparece no topo do painel do dono. No banco, o garçom é recusado ao alterar a cor e o "Fechar agora", e o dono consegue.
**Não verificado:** o envio com o login do **dono** (só como administrador, como no 1.2); os ecrãs do cliente à mesa com o logótipo/tema em Supabase real (só o cardápio público e o painel do dono); a pré-visualização em telemóvel estreito.
**Para saber:** o garçom não pode usar "Fechar agora" (é uma alteração do perfil). A morada e o WhatsApp são **públicos** por desenho (é o que o cliente vê na loja).

### 2026-12-01 · Passo 1.2: fotos no armazenamento de imagens (branch `fase-1-2-fotos`, integrada na main pelo pull request #13)
**Banco** (`supabase/migracao-fotos.sql`, aplicado no `appfood-teste`; correr depois de `migracao-assinaturas.sql`)
- Espaço `fotos` (público para leitura, 1 MB por ficheiro, só JPEG, PNG e WebP). Cada foto fica em `fotos/<endereço-da-loja>/<id>.jpg`; o estado da loja guarda só o endereço público.
- Regras: **só o dono da própria loja (ativa) e o administrador** enviam, trocam e apagam, e só na pasta da sua loja. Garçom, visitante e dono de loja suspensa não escrevem. Não há listagem pública das pastas.
- Verificado no banco, simulando cada papel (11 casos): dono só na própria pasta, recusa em pasta de outra loja, na raiz e ao mover para outra loja; visitante e garçom recusados; loja suspensa recusada; administrador escreve em qualquer uma. O banco não deixa apagar de `storage.objects` por SQL, por isso apagar só se testa pela API (testado ao vivo).

**Código**
- `src/lib/foto-url.ts` (funções puras de endereços e data URLs) e `src/lib/fotos.ts` (`salvarFoto`, `apagarFoto`). A foto é reduzida no navegador (lado maior 640 px, JPEG 75%) antes de enviar. Sem Supabase (modo local) continua a ser data URL.
- Produtos e ofertas usam o novo envio. A foto trocada, removida, descartada ao fechar a janela, ou do produto apagado, é apagada do armazenamento. Enquanto envia, o botão Salvar fica desativado.
- `POST /api/admin/lojas/[slug]/migrar-fotos` e botão "Migrar fotos para o armazenamento" na ficha: passa as fotos antigas (data URL) para o armazenamento e troca-as pelo endereço. Idempotente. Se a loja for alterada durante a migração, não grava e apaga o que enviou (409).
- Testes: `tests/fotos.spec.ts` (4 puros e 3 de ecrã em modo local). Total de 29 a passar.

**Verificado com o Supabase real (como administrador, pela interface):** um PNG de 929 KB virou um JPEG de 56 KB; qualquer pessoa lê a foto pelo endereço (200); a listagem pública vem vazia; um envio sem login dá 403; o cardápio público guarda só o endereço; remover a foto e guardar apagou o ficheiro; a migração converteu uma data URL e repetir não duplica. Dados de teste removidos (0 ficheiros, Maltafood sem produtos).
**Resto por fazer:** o ficheiro não é apagado quando se apaga uma loja inteira (o `/admin` ainda não apaga lojas). A Maltafood ficou com um evento `fotos_migradas` no histórico, do teste. Não testei o envio com o login do **dono** (só como administrador); o banco foi testado para o papel de dono.

### 2026-12-01 · Passo 1.8: lista de lojas com a assinatura (branch `fase-1-8-lista-lojas`, integrada na main pelo pull request #12)
**Banco** (`supabase/migracao-assinaturas.sql`, aplicado no `appfood-teste`; correr depois de `migracao-planos.sql`)
- `lojas` ganha `assinatura_inicio`, `assinatura_dia`, `assinatura_vence`, `assinatura_valor` (centavos), `assinatura_ciclo`, `contacto_nome` e `contacto_telefone`, com restrições (dia 1 a 31, valor não negativo, ciclo mensal ou anual).
- Novas tabelas `lojas_notas` e `lojas_historico`, só legíveis pelo super admin. O histórico é imutável (gatilho), mas apaga-se junto com a loja.
- **Correção de segurança:** a tabela `lojas` é de leitura pública (o cardápio precisa dela). Os testes mostraram que um visitante anónimo lia as colunas novas (valor da mensalidade e telefone do dono). O acesso passou a ser **por coluna**: visitantes e donos só leem `slug, nome, moeda, limite_mesas, limite_garcons, ativo, criado_em, plano, modulos, pais`. Colunas futuras ficam privadas por omissão. Verificado: `assinatura_valor`, `contacto_telefone` e `select=*` devolvem "permission denied" para anónimos.

**Código**
- `src/lib/assinatura.ts`: datas (`AAAA-MM-DD`, sem fuso), situação (sem vencimento, em dia, vence em 7 dias, em atraso), próximo vencimento mantendo o dia de cobrança (31 em fevereiro vira 28 ou 29 e volta ao 31), validação e formatação.
- `/admin`: resumo (lojas ativas, vencem em 7 dias, em atraso, sem vencimento; os contadores filtram), filtros por plano, situação e pesquisa, ordenação por vencimento, colunas Assinou em, Vence, Valor e Uso (mesas e garçons).
- **Ficha da loja** (clicar no nome ou em Ficha): editar a assinatura, **Registar pagamento** (avança um ciclo, com confirmação), contacto, notas internas (só o administrador) e histórico legível de quem mudou o quê.
- Criar loja aceita as datas e o valor da assinatura. API: `PATCH /api/admin/lojas/[slug]` com `assinatura`, `registarPagamento`, `contacto`; `GET` da ficha; `POST .../notas`. Cada alteração de estado, plano, limites, assinatura, contacto, pagamento e nova senha grava no histórico (a senha nunca vai para lá).
- Dois bugs apanhados pelos testes e corrigidos: (1) "Dia do vencimento" vazio não usava o dia em que assinou, como a ficha prometia; (2) depois de registar um pagamento o formulário mostrava o vencimento antigo, e um novo "Salvar" desfazia o pagamento.
- Modo local: a mesma ficha, notas e histórico no navegador. Testes: `tests/assinatura.spec.ts` (9, lógica de datas) e `tests/lista-lojas.spec.ts` (4, lista, filtros e ficha). Total de 22 a passar.

**Verificado com o Supabase real:** criar uma loja com datas, registar um pagamento (05/12/2026 para 05/01/2027, virando o ano) e adicionar uma nota; histórico e nota gravados com o e-mail do administrador. A loja de teste foi apagada (levou notas e histórico). A Maltafood não foi tocada.
**Não verificado:** "Nova senha" e "Suspender" a gravar no histórico com Supabase real (só o código e o modo local); o ecrã com a lista longa (só 1 a 4 lojas).

### 2026-12-01 · Passo 1.1: plano e módulos por loja (branch `fase-1-1-planos`, integrada na main pelo pull request #11)
**Banco** (`supabase/migracao-planos.sql`, aplicado no `appfood-teste`; correr depois de `schema-multiloja.sql`)
- `lojas` ganha `plano` (`whatsapp`, `delivery`, `mesa`, `completo`), `modulos text[]`, `limite_garcons` (padrão 2) e `pais` (`PT`/`BR`, já preenchido pela moeda). Lojas existentes ficam com plano `mesa` e módulo `{mesa}`: nada muda para elas.
- `app_private.tem_modulo(loja, modulo)`. As funções do cliente à mesa (`entrar_mesa`, `estado_mesa`, e `validar_convidado`, que serve `enviar_pedido`, `chamar_garcom`, `pedir_conta` e `decidir_convidado`) passam a devolver `modulo_indisponivel` se a loja não tem o módulo `mesa`.
- Gatilho `app_state_limite_mesas`: também recusa criar mesas sem o módulo `mesa`. Novo gatilho `membros_limites`: recusa garçom sem o módulo `mesa` e acima de `limite_garcons`.
- Verificado no banco com lojas temporárias (já apagadas): 10 casos, incluindo o 2.º garçom recusado com limite 1 e o dono permitido em loja sem Mesa.

**Código**
- `src/lib/planos.ts`: única definição de planos e módulos (usada pelo servidor e pelo ecrã). Plano 1 = `whatsapp`; Plano 2 = `whatsapp`+`delivery`; Plano 3 = `mesa` (entrada: 5 mesas, 2 garçons); Completo = os três.
- `src/components/loja.tsx`: `useLoja()` passa a dar `modulos`, `plano`, `limiteGarcons` e `temModulo()`; novos `RequerModulo` e `ModuloIndisponivel`. `RoleGate` (`auth.tsx`) esconde do menu o que o plano não inclui e bloqueia as rotas por prefixo (`exigir`). A página do cliente à mesa mostra "Indisponível" sem o módulo. A entrada da loja esconde o cartão do garçom sem Mesa.
- `/admin`: escolher o plano ao criar a loja, coluna Plano e Garçons, e janela "Plano e limites" para mudar o plano e os limites (mudar o plano nunca apaga dados). API `POST/PATCH /api/admin/lojas` aceita `plano` e `limiteGarcons`.
- API da Equipe: recusa criar garçom sem o módulo `mesa` ou acima do limite, **antes** de criar a conta (o banco também recusa, como rede de segurança).
- Lojas do modo local guardam o plano; a loja `demo` tem todos os módulos.
- Testes: `tests/planos.spec.ts` (3 testes). Total de 9 a passar. O servidor de testes passou a usar a pasta `.next-test` (`NEXT_DIST_DIR`), porque partilhar `.next` com o `npm run dev` fazia os testes falharem.

**Não verificado de ponta a ponta:** a rota da Equipe com um login real de dono (só o banco foi testado). O bloqueio com Supabase real foi visto no `/admin` (coluna Plano, mesas e garçons da Maltafood), não nas telas de garçom.

### 2026-12-01 · Supabase de teste (0.1, parte feita)
- Projeto `appfood-teste` criado na organização Pessoal (Free), região Frankfurt (`eu-central-1`), ref `kcftbzcycublfgfmrvjv`. O projeto que já existia nessa organização (`cardapio-tasca-do-largo`) não foi tocado.
- `supabase/schema-multiloja.sql` aplicado por inteiro e verificado: 5 tabelas, todas com RLS, 7 políticas, 6 funções públicas e 3 gatilhos.
- `.env.local` preenchido com a URL e as chaves do projeto de teste (ficheiro ignorado pelo Git, permissões só do dono). A chave `service_role` é secreta; se for exposta, gerar uma nova em Settings > API Keys.
- Login do Ricardo criado por ele em Authentication > Users e tornado administrador (`super_admins` com 1 linha).
- Verificado: o `/admin` mostra o login real do Supabase (não o simulado); a rota `/api/admin/lojas` recusa chamadas sem login (403); com a chave pública, `app_state` e `super_admins` devolvem lista vazia (dados privados protegidos); só `lojas` é legível, como previsto.
- Loja de teste `maltafood` criada pelo Ricardo no `/admin` (euro, 4 mesas, 5 categorias iniciais, 1 dono com troca de senha obrigatória). Verificado no banco e pela API pública: o cardápio público é legível, `app_state` devolve vazio para anónimos e uma mesa com token inválido responde `qr_invalido`.
- Falta do passo 0.1: Vercel (conta, variáveis de ambiente e pré-visualização por branch) e, mais tarde, o projeto de produção.

### 2026-12-01 · Fase 0 (branch `fase-0-preparacao`, integrada na main pelo pull request #10)
- **0.2 Testes de fumaça.** Playwright instalado. `tests/mesa.spec.ts` (cliente entra, garçom aprova, cliente pede, garçom vê e entrega; QR inválido), `tests/dono.spec.ts` (dono cria produto e persiste; garçom não entra na área do dono; telas abrem) e `tests/erros.spec.ts`. Corre em modo local, com as variáveis do Supabase vazias de propósito. Verificado que o teste da mesa **falha** quando se estraga a aprovação de propósito. Comandos novos: `npm run test:e2e`, `npm run typecheck`. CI em `.github/workflows/ci.yml` (tipos, build, testes) por ativar no GitHub.
- **0.3 Registo de erros (parte A).** `src/lib/erros.ts` (ponto único, regista loja e página), `src/app/error.tsx` e `global-error.tsx` (ecrã de erro amigável), `src/components/erros.tsx` (erros não tratados e promessas rejeitadas, ligado em `src/app/layout.tsx`). Falta ligar o serviço (Sentry).
- **0.1 Ambientes.** Guia passo a passo em `docs/AMBIENTES.md`. Depende de o Ricardo criar os projetos Supabase e Vercel.
- Branch criada: `fase-0-preparacao`. Build de produção e `tsc` sem erros.
- Nota: erros do ecrã de erro (`error.tsx`) não têm teste automático; só a captura de erros não tratados está testada.

### 2026-12-01
- Repositório clonado em `Sistema/Appfood/cardapio-inteligente`, dependências instaladas, servidor local em `http://localhost:3000` (loja `demo` em `/l/demo`, administração em `/admin`).
- Análise do projeto e definição dos três planos. Ver as decisões acima.
- Estudado o cardápio de referência (pedido.appfood.pt): cabeçalho, faixa de estado, banner, categorias, folha do produto com opções, sacola e checkout.
- Plano de execução publicado: https://claude.ai/artifact/1pYbasqvxRaAEtQ2M9SUBG. Análise inicial: https://claude.ai/artifact/2Lioyzq5roW9DdMHmnkvsc.
- Criado este ficheiro.
- Plano atualizado (versão 2): nova lista de lojas no `/admin` com data da assinatura, vencimento, valor e atraso (passo 1.8, manual até haver Stripe) e `/admin` v2 de gestão e suporte ampliado (passo 5.7). Decisão: o `/admin` hoje só sabe "ativa/suspensa"; não há inadimplentes nem datas até estes passos serem feitos.
- Nenhum código do sistema foi alterado ainda.
