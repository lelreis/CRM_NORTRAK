# CRM Asaas

CRM para empresas que vendem assinaturas e cobram pelo **Asaas**. Clientes, vendas, assinaturas, cobranças, faturamento e notificações em um painel, ligado direto à conta Asaas da empresa.

Este repositório é o **sistema base**: não tem nada de uma empresa específica. Cada empresa recebe uma cópia própria, com a marca dela (pasta `empresa/`), o banco dela e a chave Asaas dela.

| Pasta | O que é | Stack |
|---|---|---|
| `apps/api` | Servidor e integração com o Asaas | Node.js · Fastify · Prisma · MySQL · Zod |
| `apps/web` | Painel | Next.js 16 · TypeScript · Tailwind v4 · shadcn/ui · Recharts |
| `empresa/` | Marca e listas da empresa (nome, cores, logo, origens, motivos) | arquivos, sem código |

## O que o sistema faz

| Tela | Para quê |
|---|---|
| Início | MRR, clientes ativos, novos clientes, cancelamento, inadimplência, LTV, gráficos e o que está acontecendo no Asaas agora |
| Nova venda | Cliente + plano numa tela só. Cria no Asaas e devolve o link de pagamento (copiar ou enviar pelo WhatsApp) |
| Clientes | Busca, filtros (status, origem), ficha com assinaturas, cobranças avulsas e parceladas, notificações, cancelar plano com motivo, reativar, remover/restaurar, exportar Excel |
| Cobranças | Todas as cobranças, filtros, totais e exportar Excel |
| Faturamento (admin) | Recebido, taxas do Asaas (extrato), despesas, resultado, inadimplência por idade, gráficos, exportar Excel |
| Gestão (admin) | Produtos e planos, planos do Asaas, padrões de multa/juros/desconto, padrão de notificações, usuários |

Status do cliente: **Aguardando pagamento** → (1º pagamento confirmado) → **Ativo** ⇄ **Inadimplente** → **Cancelado** (plano cancelado com motivo; volta com "Reativar"). **Removido** = excluído do Asaas (pode ser restaurado).

---

## Marca da empresa (pasta `empresa/`)

Só você mexe nesses arquivos, na hora de instalar para cada empresa. Não precisa mexer em código.

| Arquivo | O que é |
|---|---|
| `empresa/empresa.json` | nome, nome curto, frase do login, e-mail de exemplo, **3 cores**, **origens** do cliente e **motivos de cancelamento** |
| `empresa/logo.svg` ou `logo.png` | opcional. Aparece no menu e no login, **sobre fundo escuro** (use logo clara). Sem logo, aparece a inicial + o nome curto |
| `empresa/favicon.png` (ou `.svg`) | opcional. Ícone da aba. Sem ele, o sistema gera um com a inicial e as cores |

Cores (formato `#RRGGBB`):
- `principal`: botões, destaques, gráficos;
- `escura`: menu lateral, login e textos (precisa ser bem escura);
- `destaque`: detalhes e a segunda cor dos gráficos.

O sistema calcula os outros tons sozinho e garante contraste de leitura. Mudou alguma coisa na pasta? Reinicie a API e o painel.

Detalhes e exemplo: `empresa/LEIA-ME.md`.

---

## Instalação (sem Docker)

Pré-requisitos: **Node 20+** e **MySQL 8**.

```bash
# 1. Crie o banco no MySQL (um banco por empresa)
#    CREATE DATABASE crm_asaas CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

# 2. Dependências (gera o Prisma Client automaticamente)
npm install

# 3. Configuração
cp apps/api/.env.example apps/api/.env               # banco, AUTH_SECRET, WEB_ORIGIN
cp apps/api/.env.asaas.example apps/api/.env.asaas   # chave e token do Asaas
cp apps/web/.env.example apps/web/.env.local
#    edite empresa/empresa.json e coloque a logo (opcional)
#    no apps/api/.env, confira DB_PORT, DB_PASSWORD e DB_NAME (um banco por empresa!)

# 4. Gerar os segredos (rode 2 vezes, um código para cada)
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
#    1º código: AUTH_SECRET no apps/api/.env
#    2º código: ASAAS_WEBHOOK_TOKEN no apps/api/.env.asaas

# 5. Tabelas
#    se a pasta apps/api/prisma/migrations JÁ existe:
npm run db:deploy
#    se NÃO existe (só na primeira vez):
npm run db:migrate       # quando pedir o nome, digite: init

# 6. Primeiro administrador (mostra uma senha temporária)
npm run admin:criar -- admin@empresa.com.br "Nome do Administrador"

# 7. Rodar (desenvolvimento)
npm run dev
```

- Painel: http://localhost:3000
- API: http://localhost:3333/api (saúde em http://localhost:3333/health)
- Ver o banco: `npm run db:studio` ou o MySQL Workbench

> A URL do banco é montada com `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD` e `DB_NAME`. Se a senha tiver `#`, use aspas: `DB_PASSWORD="minha#senha"`.
> Gere o `AUTH_SECRET` com: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
> Mudou o `schema.prisma`? `npm run db:migrate -- --name descricao` e faça commit da pasta `apps/api/prisma/migrations/`. Nunca apague essa pasta.

### Produção (servidor próprio, sem Docker)

```bash
npm install
npm run db:deploy        # aplica as migrações (não apaga dados)
npm run build            # compila a API e o painel
npm run start -w apps/api    # API na porta 3333
npm run start -w apps/web    # painel na porta 3000
```

Checklist:
- `NODE_ENV=production`, `AUTH_SECRET` novo e `WEB_ORIGIN=https://crm.empresa.com.br` no `apps/api/.env`;
- HTTPS obrigatório (ex.: Nginx + Certbot) apontando para o painel na porta 3000. A API não precisa ficar exposta: o painel repassa `/api/*` para ela;
- mantenha os dois processos ligados com um gerenciador (ex.: PM2) e configure para subir junto com o servidor;
- **backup diário do MySQL** guardado fora do servidor;
- webhook do Asaas apontando para `https://crm.empresa.com.br/api/webhooks/asaas` (passo a passo abaixo).

---

## Uma cópia por empresa (como manter)

O `crm-asaas` é o sistema base. Cada empresa tem um repositório próprio, criado a partir dele e **ligado a ele** para receber as melhorias.

Criar a cópia de uma empresa nova (uma vez):

```bash
git clone https://github.com/SEU_USUARIO/crm-asaas.git crm-empresa-x
cd crm-empresa-x
git remote rename origin upstream              # "upstream" = sistema base
git remote add origin https://github.com/SEU_USUARIO/crm-empresa-x.git
#   edite empresa/empresa.json e a logo, faça commit
git push -u origin main
```

Levar uma melhoria do sistema base para a empresa:

```bash
git pull upstream main     # traz as novidades do base
npm install
npm run db:deploy          # se vier migração nova
npm run build              # em produção
git push                   # guarda no repositório da empresa
```

Regras para não dar conflito:
- melhoria que serve para todas as empresas → faça no **crm-asaas** e puxe nas cópias;
- personalização só de uma empresa → faça só na cópia dela, de preferência em arquivos novos;
- a pasta `empresa/` de cada cópia é dela: no base fica a marca de exemplo.

---

## Asaas

1. `cp apps/api/.env.asaas.example apps/api/.env.asaas`
2. Gere a chave de API no Asaas da empresa e coloque em `ASAAS_API_KEY`. Use `ASAAS_ENV=sandbox` com chave `$aact_hmlg_` e `ASAAS_ENV=production` com chave `$aact_prod_`. O sistema não inicia se a chave e o ambiente não combinarem.
3. Gere o `ASAAS_WEBHOOK_TOKEN`: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
4. No Asaas (Integrações → Webhooks), cadastre `https://<endereço do CRM>/api/webhooks/asaas` com o mesmo token e os eventos de **cobrança** e **assinatura**.
5. `ASAAS_NOTIFICACOES=false` enquanto testa na conta real (clientes criados pelo CRM nascem sem avisos). Depois, `true`.
6. `ASAAS_SINCRONIZACAO_HORA=3`: sincronização diária de segurança. O dia a dia chega pelo webhook.

Primeira vez numa empresa que já usa o Asaas: em **Clientes → Sincronizar com Asaas** o CRM importa clientes, assinaturas e cobranças. Depois, em **Gestão → Planos do Asaas**, ligue cada descrição de assinatura a um plano do CRM.

Eventos: pagamento confirmado → cobrança **Paga** e cliente **Ativo** · cobrança vencida → cliente **Inadimplente** · estorno, cobrança removida, fatura/boleto visualizados e mudanças de assinatura também são registrados. Todo aviso fica salvo em `WebhookEvento`, e avisos repetidos são ignorados.

---

## Login e segurança

- **Primeiro acesso**: `npm run admin:criar -- email "Nome"` cria (ou redefine) um administrador com senha temporária.
- **Senha temporária**: troca obrigatória no primeiro acesso (mín. 10 caracteres, letras e números).
- **Perfis**: *Administrador* (tudo) e *Operador* (clientes, vendas e cobranças). A API bloqueia por perfil, não só a tela.
- **Senhas**: hash `scrypt` com salt aleatório; nunca são devolvidas pela API.
- **Sessão**: cookie `crm_sessao` `httpOnly` + `SameSite=Lax` (+ `Secure` em produção). O banco guarda só o HMAC do token. Expira após 8h sem uso.
- **Força bruta**: limite de tentativas por IP e bloqueio da conta por 15 min após 5 senhas erradas.
- **CSRF**: alterações só com `Origin` igual a `WEB_ORIGIN`.
- **LGPD**: exportações para Excel são só de administradores e ficam na auditoria.
- **Segredos**: `.env`, `.env.asaas` e qualquer `.env.*` ficam fora do Git (só os `*.example` vão). Confira com `git status` antes de cada commit.

## Dependências

- `npm audit` deve retornar **0 vulnerabilidades**. Não use `npm audit fix --force` sem revisar.
- `allowScripts` (raiz) libera scripts de instalação só dos pacotes que precisam (`prisma`, `@prisma/client`, `@prisma/engines`, `esbuild`).

## Estrutura

```
empresa/                       marca e listas da empresa (empresa.json, logo, favicon)
apps/api
  prisma/schema.prisma         modelos: Produto, Plano, Cliente, Cobranca, Assinatura, Usuario,
                               WebhookEvento, Auditoria, LancamentoAsaas, Despesa, configurações
  src/server.ts                Fastify + rotas em /api
  src/routes/                  dashboard, clientes, assinaturas, cobrancas, planos, faturamento,
                               notificacoes, exportar, usuarios, asaas, webhooks
  src/services/                regras: eventos de pagamento, sincronização, cancelamento, faturamento
  src/integrations/asaas/      cliente da API do Asaas
  src/lib/empresa.ts           lê empresa/empresa.json
apps/web
  src/app/(painel)/            páginas
  src/lib/empresa.ts           lê empresa/empresa.json no servidor
  src/lib/tema.ts              calcula as cores do painel a partir das 3 cores da marca
  src/app/marca/[arquivo]/     serve a logo e o favicon
  src/components/              menu, gráficos, componentes compartilhados (shadcn/ui em ui/)
```
