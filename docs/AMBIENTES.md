# Ambientes: teste e produção (passo 0.1)

Dois ambientes separados, para testar sem tocar nas lojas reais.

| Ambiente | Banco (Supabase) | Hospedagem (Vercel) | Quem usa |
|---|---|---|---|
| **Teste** | projeto `appfood-teste` | pré-visualização de cada branch | nós, para testar cada mudança |
| **Produção** | projeto `appfood-prod` | branch `main` | as lojas reais |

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

## 3. Vercel (pré-visualização por branch)

1. Em https://vercel.com, **Add New > Project** e importe o repositório do GitHub.
2. Em **Settings > Environment Variables** crie as três variáveis:
   - Para **Preview** (branches): os valores do projeto `appfood-teste`.
   - Para **Production** (`main`): os valores do projeto `appfood-prod`, quando o criar.
3. Cada pull request passa a ter um endereço próprio de pré-visualização ligado ao Supabase de teste.

## 4. Supabase de produção (quando houver a primeira loja real)

Repita o passo 1 com um projeto `appfood-prod` e ligue-o só à variável **Production** da Vercel. Não corra testes nem dados de demonstração nele.

## Verificação (o passo 0.1 está pronto quando)

- [ ] O `/admin` local abre com o Supabase de teste e lista as lojas.
- [ ] Criar uma loja de teste no `/admin` funciona e o cardápio dela abre em `/l/<slug>`.
- [ ] Um pull request mostra um endereço de pré-visualização na Vercel que também funciona.
