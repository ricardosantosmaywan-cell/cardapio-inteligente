# Ambientes: teste e produção (passo 0.1)

Dois bancos separados (teste e real), para experimentar sem tocar nas lojas reais.

## Como está hoje (desde 2026-12-03)

| Onde | Endereço | Código | Banco (Supabase) | Para quê |
|---|---|---|---|---|
| **Computador** | `http://localhost:3000` | a branch em trabalho | teste (`appfood-teste`, `kcftbzcycublfgfmrvjv`) | construir |
| **Pré-visualização** (Vercel) | um endereço por branch enviada ao GitHub | essa branch | teste (o mesmo) | experimentar no telemóvel antes de publicar |
| **Site real** | https://cardapio-inteligente-sooty.vercel.app | `main` | real (projeto `cardapio-tasca-do-largo`, `qhgblruxbnmhggbykisy`) | lojas e clientes |

Pré-visualização do Plano 1 (branch `plano-1-whatsapp`): https://cardapio-intelige-git-7bd855-ricardosantosmaywan-cells-projects.vercel.app (a loja de teste está em `/l/maltafood`; a Vercel pode pedir login).

**Regras**
- Juntar uma branch à `main` **publica no site real**. Antes: cópia de segurança do banco real e migrações aplicadas.
- Computador e pré-visualização partilham o banco de teste: o que se muda num aparece no outro.
- Na pré-visualização os dados são de teste, mas o **WhatsApp é verdadeiro**: use um número seu.
- Não enviar a clientes nem imprimir QR com endereços de `localhost` ou de pré-visualização.
- Uma variável mudada na Vercel só vale depois de **recompilar** (um novo envio à branch). O botão "Redeploy" do aviso pode voltar a publicar o site real: feche o aviso.
- Antes de gravar dados numa pré-visualização nova, confirmar nas ferramentas do navegador (Rede) que o Supabase chamado é o de teste.

> **Segurança:** as chaves nunca vão para o Git nem para o chat. Entram só no ficheiro `.env.local` (computador) e nas variáveis de ambiente da Vercel. A `SUPABASE_SERVICE_ROLE_KEY` **nunca** leva o prefixo `NEXT_PUBLIC_`.

## 1. Supabase de teste (faça primeiro)

1. Em https://supabase.com crie um projeto chamado `appfood-teste`. Região: `eu-west` (Irlanda ou Paris) para Portugal, ou `sa-east-1` (São Paulo) para o Brasil.
2. **SQL Editor > New query**: cole e corra o conteúdo de `supabase/schema-multiloja.sql`. Pode correr mais de uma vez. Depois corra, do mesmo modo e por esta ordem, `supabase/migracao-planos.sql` (plano, módulos e limite de garçons) `supabase/migracao-assinaturas.sql` (datas da assinatura, contacto, notas e histórico; também restringe as colunas públicas da tabela `lojas`) `supabase/migracao-fotos.sql` (armazenamento das fotos e quem pode escrever), `supabase/migracao-preco-opcoes.sql` (preço com opções calculado no servidor) e `supabase/migracao-cozinha.sql` (tela da cozinha).
3. **Authentication > Users > Add user**: crie o seu utilizador (e-mail e senha) com "Auto Confirm User" ligado.
4. No SQL Editor corra, trocando pelo seu e-mail:
   ```sql
   insert into public.super_admins (user_id)
     select id from auth.users where email = 'SEU-EMAIL-AQUI' on conflict do nothing;
   ```
5. **Settings > API**: copie a *Project URL*, a chave *anon public* e a chave *service_role*.

## 2. Ligar o computador ao ambiente de teste

Na pasta do projeto crie o ficheiro `.env.local` (já está no `.gitignore`):

```bash
cp .env.local.example .env.local
```

Preencha as três variáveis com os valores do passo 1.5 e reinicie o servidor (`npm run dev`). A app deixa o modo local e passa a usar o Supabase de teste. Abra `/admin` e entre com o utilizador criado.

> Os testes automáticos (`npm run test:e2e`) **ignoram** o `.env.local` de propósito e correm sempre em modo local, para nunca escreverem num banco real.

## 3. Vercel (pré-visualização por branch): feito

Em **Settings > Environment Variables** há seis linhas, as três variáveis duas vezes:

| Variável | Só **Production** | Só **Preview** |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | banco real | banco de teste |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | banco real | banco de teste |
| `SUPABASE_SERVICE_ROLE_KEY` (tipo **Secret**) | banco real | banco de teste |

Cada linha tem **um só ambiente** marcado. Os valores de teste são os do `.env.local`. Pendente: mudar para **Secret** a `SUPABASE_SERVICE_ROLE_KEY` de Preview.

Cada branch enviada ao GitHub passa a ter um endereço próprio de pré-visualização.

## 4. Banco real

O banco de produção é o projeto `cardapio-tasca-do-largo`, que já existia. Não correr testes nem dados de demonstração nele. Cada migração aplica-se primeiro no `appfood-teste`.

## Verificação (passo 0.1)

- [x] O `/admin` local abre com o Supabase de teste e lista as lojas.
- [x] Criar uma loja de teste no `/admin` funciona e o cardápio dela abre em `/l/<slug>`.
- [x] A pré-visualização de uma branch na Vercel abre e usa o banco de teste (conferido em 2026-12-03).
