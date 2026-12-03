# Cardápio inteligente — multi-loja

Next.js 14 + TypeScript + Supabase. Cardápio digital por mesa (cliente, garçom e dono), agora com **várias lojas** e uma **tela de administração** para criar lojas. Versão para o Brasil (R$, pt-BR); o euro continua disponível por loja.

## Rotas

| Rota | Quem | O quê |
|---|---|---|
| `/admin` | Super administrador (Ricardo) | Cria, suspende e reativa lojas; cria o login do dono; nova senha temporária |
| `/l/<slug>` | Todos | Entrada da loja (nome e acessos); nas lojas com WhatsApp é o cardápio de encomendas |
| `/l/<slug>/pedir` | Cliente | Encomendas pelo WhatsApp (se a loja tiver o módulo) |
| `/l/<slug>/mesa/<token>` | Cliente (QR da mesa) | Cardápio e pedidos |
| `/l/<slug>/garcom` | Garçom ou dono | Mesas, pedidos, produtos em falta |
| `/l/<slug>/dono` | Dono | Produtos, categorias, ofertas, mesas e QR, relatório, equipe |
| `/l/<slug>/cozinha` | Cozinha, garçom ou dono | Pedidos a preparar: novo → em preparação → pronto (só se a loja a tiver ligada) |

## Como funciona

- Cada loja é uma linha de `app_state` (id = slug) + uma linha em `lojas`. Tudo isto é criado pela rota `/api/admin/lojas`, que usa a chave de serviço do Supabase (só no servidor).
- Login real com Supabase Auth. Papéis em `membros` (dono, garçom, cozinha) e `super_admins`.
- Moeda por loja (`establishment.currency`: BRL ou EUR). Sem Supabase configurado, a app corre em **modo local** (localStorage, loja `demo` com dados de exemplo).

## Encomendas pelo WhatsApp (Plano 1)

O desenho segue o modelo https://pedido.appfood.pt, com a cor de cada loja. O cliente escolhe os produtos, preenche entrega ou recolha e a forma de pagamento, e o pedido abre escrito no WhatsApp da loja; só chega quando o cliente carrega em enviar. O sistema não guarda o pedido nem cobra. O dono encontra o endereço no **Perfil da loja** e em **Link e QR do cardápio** (copiar, partilhar, QR e cartaz). Antes de receber pedidos, em **Painel do dono › Perfil**: número de WhatsApp, horário, e entrega e/ou levantamento (tempos, taxa, mínimo).

## Venda ao balcão

Para quem pede e leva. O dono liga em **Equipe** (é criada a categoria **Balcão**, fora da cozinha, para pôr tudo o que se vende ali); o funcionário usa o botão **Venda ao balcão** no ecrã das mesas, toca nos produtos e na forma de pagamento, que finaliza a venda. Não abre mesa nem vai para a cozinha: com a tela da cozinha ligada, só aparece o que não passa por ela (categorias como bebidas, ou produtos já prontos como coxinhas). O pagamento é fora do sistema.

## Forma de pagamento e caixa do dia

O sistema é de gestão: **não processa pagamentos**. O funcionário recebe o valor e regista como foi pago (MB Way, Multibanco, Numerário ou Transferência; em lojas em Real: Pix, Cartão, Dinheiro ou Transferência). Ao fechar uma mesa com consumo, a escolha é obrigatória. **Dividir a conta** permite repartir o total por várias formas; a mesa só fecha quando as partes somam o total. Em **Relatório**, a **Caixa do dia** soma mesas e balcão por forma de pagamento.

## Tela da cozinha

- **Opcional por loja.** O dono liga em **Equipe › Tela da cozinha** e define a partir de quantos minutos um pedido fica destacado (padrão 15). Fica em `establishment.kitchen = { enabled, alertMin }`. Num espaço pequeno pode ficar desligada: o garçom continua a trabalhar como antes.
- **Estados do pedido na cozinha:** `novo` (por defeito) → `preparo` → `pronto`, em `orders[].kitchen`, com `prepStartedAt` e `readyAt`. O estado do serviço (enviado, visto, entregue) continua a ser do garçom.
- **Aviso ao garçom:** quando a cozinha marca "pronto", o ecrã das mesas mostra "pedido pronto para servir" (com som) e a mesa ganha a etiqueta "pronto". Na página da mesa cada pedido mostra o estado na cozinha. O pedido sai da cozinha quando o garçom o entrega.
- **Papel novo `cozinha`.** O dono cria o acesso em **Equipe** (função "Cozinha"). A cozinha **não lê `app_state`** (onde estão celulares, nomes e preços): vê os pedidos pela função `cozinha_pedidos` e muda o estado por `cozinha_marcar`, que só devolvem mesa, hora, itens, quantidades, observação e estado. O dono e o garçom também podem abrir a cozinha.
- **Supabase:** `supabase/migracao-cozinha.sql` (depois de `migracao-preco-opcoes.sql`). Só funciona nos planos com mesas.
- **Atualização:** a cozinha consulta de 3 em 3 segundos (sem Realtime, porque não lê `app_state`).
- **Categorias fora da cozinha (ex.: bebidas).** Em **Categorias**, o dono desliga "Cozinha" nas categorias que o garçom serve sozinho (`categories[].skipKitchen`). Esses produtos não aparecem na cozinha e um pedido só com eles não vai para a cozinha. Ao ligar a cozinha pela primeira vez, as categorias com "bebida" no nome ficam já fora.
- **Produtos já prontos.** Em **Produtos**, o campo "Cozinha" muda um produto só (`products[].skipKitchen`): "Não passa: já está pronto" (coxinhas, pastéis de nata) ou "Passa: é feito na cozinha". Sem escolha, segue a categoria. Os menus de categorias em Produtos vêm separados em "Vão para a cozinha" e "Balcão (não vão para a cozinha)".
- **Aviso ao garçom:** se tentar entregar um item que passa pela cozinha (ou "Entregar tudo") antes de a cozinha o marcar pronto, aparece "A cozinha ainda não acabou" com "Esperar pela cozinha" ou "Entregar mesmo assim". As bebidas entregam-se sem aviso.
- **O cliente vê o estado:** no telemóvel, o pedido mostra "Em preparação" e "Pronto, já vai para a mesa" até o garçom o entregar.
- **Opções do produto:** a cozinha vê o que o cliente escolheu (ex.: "Ponto: Mal passado"), sem preços.

### Como testar a cozinha

1. Modo local: entre como dono, ligue a cozinha em Equipe, abra `/l/demo/cozinha`, passe um pedido a "em preparação" e "pronto" e veja o aviso em `/l/demo/garcom`. Ao entregar o pedido na mesa, ele sai da cozinha.
2. Com Supabase (depois de aplicar `migracao-cozinha.sql`): em Equipe, adicione um e-mail com a função Cozinha, entre com ele em `/l/<slug>/cozinha` e confirme que `/l/<slug>/garcom` e `/l/<slug>/dono` dizem "Sem acesso".

## Fotos (Supabase Storage)

- **Com Supabase:** as fotos de produtos, ofertas e do perfil da loja são reduzidas no navegador e enviadas para o bucket público `fotos`, na pasta da loja (`<slug>/<nome-aleatório>.jpg`). No estado da loja fica só o endereço.
- **Quem escreve:** só o dono da loja (ou o administrador). O garçom e a cozinha não. Qualquer pessoa vê a foto se tiver o endereço; não há listagem pública. Limite de 2 MB por ficheiro (WebP, JPEG ou PNG).
- **Limpeza:** ao trocar ou remover uma foto, ou remover o produto ou a oferta, a foto antiga é apagada (se falhar, fica só um ficheiro órfão).
- **Mover fotos antigas:** em **Produtos** (painel do dono) aparece o aviso quando há fotos dentro dos dados da loja ou ficheiros da própria app (ex.: `/demo/...`). Envia tudo primeiro e só depois troca; se algo falhar, nada é alterado.
- **Sem Supabase (demo local):** a imagem continua dentro do estado (localStorage).
- **Supabase:** `supabase/migracao-fotos.sql`.

## Experimentar sem Supabase

Sem as variáveis do Supabase a app corre em **modo local**: `/admin` também funciona (as lojas ficam só no localStorage deste navegador e o login do dono é simulado). Bom para ver a tela e testar; não é partilhado entre aparelhos.

## Configurar

1. Crie um projeto no Supabase (para o Brasil: região São Paulo, `sa-east-1`).
2. SQL Editor: corra `supabase/schema-multiloja.sql`.
3. Authentication > Users: crie o seu utilizador e corra o `insert into super_admins …` que está no fim do ficheiro SQL.
4. Copie `.env.local.example` para `.env.local` e preencha as 3 variáveis. Na Vercel, as mesmas em Settings > Environment Variables (a `SUPABASE_SERVICE_ROLE_KEY` nunca com prefixo `NEXT_PUBLIC_`).
5. `npm install && npm run dev`, abra `/admin`.

## Criar uma loja nova

`/admin` > **Nova loja**: nome, endereço (slug), moeda, número de mesas e e-mail do dono. A senha temporária do dono aparece **uma única vez**.

## Limite de mesas (preço)

Cada loja tem `limite_mesas`, definido pelo administrador em `/admin` (clicar em **Mesas** na linha da loja). O dono vê "Mesas em uso: X de Y" e não cria acima do limite; no Supabase o gatilho `app_state_limite_mesas` impõe a regra no servidor.

## Segurança dos dados

- **Sem login, só se vê o cardápio.** Nome da loja, categorias, produtos e ofertas ficam em `cardapio_publico` (leitura pública). Mesas, clientes, **celulares** e pedidos ficam em `app_state`, que só o dono e o garçom da própria loja leem e alteram, com login.
- **O cliente à mesa nunca lê nem escreve `app_state`.** Entra, vê o estado, pede, chama o garçom e pede a conta por funções no servidor (`entrar_mesa`, `estado_mesa`, `enviar_pedido`, `chamar_garcom`, `pedir_conta`, `decidir_convidado`). Cada convidado recebe uma **chave secreta** ao entrar; sem ela (e sem o QR certo) nada funciona. **Os preços e a disponibilidade vêm sempre do servidor**, nunca do ecrã do cliente.
- **O garçom** mexe na operação (mesas, clientes, pedidos, esgotado), mas **não** altera cardápio, preços, ofertas nem o número de mesas.
- Cada loja só acede à sua; o limite de mesas é imposto no servidor.
- Limites contra abuso: 30 convidados por mesa, 200 pedidos por sessão, 40 linhas por pedido.

### Atualizar um projeto Supabase que já existe (duas fases)

1. Corra `supabase/seguranca-fase1.sql` (só acrescenta; a versão antiga da app continua a funcionar).
2. Publique a app nova.
3. Corra `supabase/seguranca-fase2.sql` (fecha o acesso aberto). Convidados que estavam numa mesa antes da fase 1 têm de voltar a entrar (não tinham chave secreta).

Projeto novo: `supabase/schema-multiloja.sql` já inclui tudo.

## Limites conhecidos (antes de clientes reais em volume)

- Com Supabase, as fotos novas vão para o armazenamento de imagens (`supabase/migracao-fotos.sql`). Lojas com fotos antigas usam "Mover fotos para o armazenamento" (painel do dono, em Produtos) ou "Migrar fotos" (ficha do `/admin`). Ainda não há limite de fotos por loja.
- O aviso de privacidade na entrada da mesa é um texto base: falta revisão jurídica e os termos de serviço.
- O cliente à mesa atualiza de 3 em 3 segundos (consulta), sem Realtime.
- Sem limite de pedidos por IP/minuto: falta proteção contra um script que tente adivinhar QR codes ou criar muitos convidados.
