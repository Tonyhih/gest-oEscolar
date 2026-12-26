# PJschool: sistema de gestão escolar (Angola)

Projecto final de Desenvolvimento Web Avançado. É uma plataforma web para **várias escolas**, segundo o sistema de ensino angolano:

| Nível | Classes |
|---|---|
| Ensino Primário | Iniciação e 1.ª a 6.ª |
| I Ciclo do Ensino Secundário | 7.ª a 9.ª |
| II Ciclo, Ensino Geral | 10.ª a 12.ª |
| II Ciclo, Técnico-Profissional | 10.ª a 13.ª (a 13.ª é de estágio e TFC) |

## Stack

| Camada | Tecnologia | Alojamento |
|---|---|---|
| Front-end | Vue 3, Vite, Vue Router, Pinia, Bootstrap | VPS da Hostinger (Caddy), atrás da Cloudflare |
| API | Node.js 24, Express 5, Zod, JWT | VPS da Hostinger (Docker) |
| Base de dados | PostgreSQL 16 | Neon |

## Documentação

| Fase | Documento | Estado |
|---|---|---|
| 0. Enquadramento | [docs/00-enquadramento.md](docs/00-enquadramento.md) | Aprovado |
| 1. Requisitos | [docs/01-requisitos.md](docs/01-requisitos.md) | Aprovado |
| 2. Arquitectura e contrato | [docs/02-arquitetura.md](docs/02-arquitetura.md) · [docs/openapi.yaml](docs/openapi.yaml) | Aprovado |
| 3. Dados (PostgreSQL) | [docs/03-dados.md](docs/03-dados.md) | Aprovado |
| 4. Back-end | [docs/04-backend.md](docs/04-backend.md) | Aprovado |
| 5. Front-end | [docs/05-frontend.md](docs/05-frontend.md) | Aprovado |
| 6. Publicação | [docs/06-publicacao.md](docs/06-publicacao.md) | Publicado |
| Resumo do MVP | [docs/07-funcionalidades.md](docs/07-funcionalidades.md) | Actualizado |
| 8. Arquitectura-alvo (MVC com POO, isolamento, escala) | [docs/08-arquitectura-alvo.md](docs/08-arquitectura-alvo.md) | Aprovado |
| 9. Teste de carga (fase 0: 3000 professores a lançar notas) | [docs/09-teste-de-carga.md](docs/09-teste-de-carga.md) | Concluído |
| 11. Cópias de segurança da base de dados | [docs/11-copias-de-seguranca.md](docs/11-copias-de-seguranca.md) | Em revisão |

## Experimentar já (sem instalar o PostgreSQL)

```bash
cd api && npm install && npm run dev:memoria     # terminal 1: API com dados fictícios
cd web && npm install && npm run dev             # terminal 2: http://localhost:5173
```

Entre com o utilizador `1011` (director), `1014` (secretaria), `1016` (Adão, professor; também com o telemóvel `923 100 102`) ou `1015` (Lurdes, professora), com a palavra-passe `Teste#2026`. A equipa da escola entra com o utilizador, o telemóvel ou o email (`director@lda101.test`…).

## Começar (API com PostgreSQL)

```bash
cd api
npm install
cp .env.example .env     # preencher DATABASE_URL
npm run migrar           # cria as tabelas
npm run seed             # dados fictícios de teste (só em desenvolvimento)
npm run dev              # API em http://localhost:3000/api/v1
npm test                 # 443 testes (não precisam de servidor PostgreSQL)
```

## Regras de avaliação

- **MAC** = média ponderada das 5 avaliações contínuas lançadas (pesos por classe, 20% por omissão).
- **MT** = (MAC + NPP + NPT) / 3; no 3.º trimestre das classes de exame do ensino geral, MT = MAC.
- **Ensino técnico (II Ciclo):** MT = (MAC + CP1 + CP2) / 3 em todos os trimestres; nas classes normais, MF = média das 3 MT.
- **MFD** = média das 3 MT.
- **Classes de exame** (6.ª, 9.ª e 12.ª, e as do técnico): CAP = média das 3 MT; CF = CAP × 0,4 + PF (prova final) × 0,6, arredondada à unidade.
- **Arredondamento:** só na nota final de cada disciplina (9,5 → 10).
- **Transição (classes normais):** até 2 negativas, cada uma superior a 7 (escala 0–20) ou a 3,5 (escala 0–10), e nenhuma numa disciplina-chave.
- **Transição (classes de exame):** todas as disciplinas com positiva.
- **13.ª classe:** estágio e TFC, cada um com nota ≥ 10.

Os dados de teste são fictícios.

## Publicação

Em https://pjschool.tech: site e API em contentores Docker na VPS da Hostinger, atrás da Cloudflare, e base de dados no Neon. Cada merge no `main` publica pelo workflow `vps.yml`. O passo a passo está em [docs/10-vps-hostinger.md](docs/10-vps-hostinger.md); a publicação anterior (Render e GitHub Pages) está em [docs/06-publicacao.md](docs/06-publicacao.md).

## Revisão de segurança (AppSec, 27 etapas)

Instruções para auditar e corrigir a segurança do PJschool. A referência é o OWASP Top 10 e o OWASP ASVS. A revisão é feita **por fases**; cada fase termina com um plano aprovado antes de qualquer alteração.

### Contexto

- **Stack:** Vue 3 (Vite, Pinia) + Node.js 24 / Express 5 + PostgreSQL 16 (Neon).
- **Alojamento:** site e API na VPS da Hostinger (Docker, Caddy), atrás da Cloudflare; base de dados no Neon.
- **Dados sensíveis:** contas da equipa da escola, dos encarregados e dos alunos; dados pessoais dos alunos (Lei n.º 22/11); notas; pagamentos e propinas.

### Regras de trabalho

1. Primeiro, **ler** o projecto e apresentar um **plano** com os problemas encontrados, por gravidade (Crítico, Alto, Médio, Baixo). Não alterar nada antes de o plano ser aprovado.
2. Corrigir **um item de cada vez**, com alterações pequenas e explicadas. Não alterar funcionalidades nem a interface sem avisar.
3. Nunca escrever segredos reais no código, nos logs nem na conversa.
4. Quando algo exigir acção do responsável (por exemplo, trocar chaves num painel externo), dizer exactamente o que fazer.
5. No fim, entregar o relatório da etapa 27.

### Fases

| Fase | Etapas | Tema | Estado |
|---|---|---|---|
| 1 | 01–05 | Autenticação, chaves, base de dados, HTTPS, palavras-passe | Corrigida ([relatório](docs/04-backend.md#revisão-de-segurança-fase-1-etapas-0105)) |
| 2 | 06–10 | Validação, XSS, monitorização, rotas de administração, consultas parametrizadas | Corrigida ([relatório](docs/04-backend.md#revisão-de-segurança-fase-2-etapas-0610)) |
| 3 | 11–15 | Variáveis de ambiente, limite de pedidos, CORS, cabeçalhos, cookies | Corrigida ([relatório](docs/04-backend.md#revisão-de-segurança-fase-3-etapas-1115)) |
| 4 | 16–20 | CSRF, recuperação de acesso, uploads, pagamentos, modo de produção | Corrigida ([relatório](docs/04-backend.md#revisão-de-segurança-fase-4-etapas-1620)) |
| 5 | 21–27 | Dependências, pacotes, ficheiros expostos, histórico do Git, chaves, revisão por áreas, testes e relatório | Corrigida ([relatório final](docs/04-backend.md#relatório-final-da-revisão-de-segurança-etapa-27)) |

### Checklist

01. **Autenticação a sério:** login real no servidor; sessões/JWT com expiração curta e segredo forte; logout que invalida a sessão. Nenhuma página privada pode ser protegida apenas no front-end.
02. **Chaves de API escondidas:** nenhuma chave (sk_live, tokens, etc.) no código do front-end nem no bundle. As chamadas a APIs pagas passam pelo back-end.
03. **Base de dados protegida:** sem acesso público. Utilizador da BD com permissões mínimas, IP/rede restritos e regras RLS activas quando existirem. Cada utilizador só acede aos seus próprios dados (sem IDOR).
04. **HTTPS obrigatório:** redireccionar todo o HTTP para HTTPS e manter o certificado válido.
05. **Palavras-passe com hash:** bcrypt (custo ≥ 12) ou argon2. Ninguém, nem o administrador, consegue ler a palavra-passe. Nunca a guardar nos logs.
06. **Formulários validados no servidor:** schema (Zod) em todas as rotas. Rejeitar valores impossíveis (quantidade -3, preço enviado pelo cliente, campos a mais). A validação no front-end serve apenas a experiência de uso.
07. **Protecção contra XSS:** escapar todo o output; não usar `v-html`/`innerHTML` com dados do utilizador; sanitizar (DOMPurify) quando o HTML for indispensável. Testar com `<script>` em comentários e perfis.
08. **Actividade suspeita monitorizada:** registar logins falhados, mudanças de permissões e acções de administração. Alertar perante padrões suspeitos (por exemplo, muitos logins falhados seguidos) e bloquear temporariamente a conta/IP.
09. **Rotas de administração trancadas:** todas as APIs de administração verificam o perfil **no servidor** em cada pedido. Esconder o botão não conta.
10. **Consultas parametrizadas:** nenhuma query concatena strings. O dado nunca se torna código (injecção SQL).
11. **Variáveis de ambiente:** os segredos (`DATABASE_URL`, `JWT_SECRET`…) ficam no `.env`; o `.env` está no `.gitignore` e existe um `.env.example` sem valores.
12. **Limite de pedidos (rate limiting):** global, e mais apertado no login, na activação, na recuperação de acesso e nas rotas caras (PDF, importações).
13. **CORS restrito:** só a origem oficial da aplicação. Nunca `*` com credenciais.
14. **Cabeçalhos de segurança:** Content-Security-Policy, Strict-Transport-Security, X-Frame-Options: DENY, X-Content-Type-Options: nosniff e Referrer-Policy (helmet).
15. **Cookies de sessão protegidos:** HttpOnly, Secure e SameSite=Lax/Strict (se forem usados cookies).
16. **Protecção contra CSRF:** token em todos os formulários e pedidos que alteram estado (ou demonstrar que não se aplica).
17. **Códigos de recuperação que expiram:** validade curta, uso único, valor aleatório guardado em hash e invalidado depois de usado.
18. **Uploads com tipo e tamanho:** validar o tipo real (magic bytes, não só a extensão) e o tamanho máximo, renomear os ficheiros e guardá-los fora da pasta pública.
19. **Preços e pagamentos conferidos no servidor:** o valor vem sempre da BD, nunca do cliente; um pagamento de um provedor externo só é confirmado pelo seu webhook assinado.
20. **Modo debug desligado em produção:** `NODE_ENV=production`, erros genéricos para o utilizador (sem stack traces), sem `console.log` sensíveis e sem source maps públicos.
21. **Dependências actualizadas:** `npm audit` na API e no front-end, e corrigir as vulnerabilidades.
22. **Pacotes sem uso removidos.**
23. **Ficheiros expostos:** confirmar que `.env`, configuração, cópias de segurança, `.git` e logs não são acessíveis por URL.
24. **Histórico do Git varrido:** procurar segredos em commits antigos (gitleaks/trufflehog) e dizer o que se encontrou e onde.
25. **Chaves trocadas:** qualquer chave que tenha aparecido no código ou no histórico é **revogada** e substituída. Apagá-la do código não chega.
26. **Revisão de segurança completa por áreas:** autenticação, pagamentos, dados, ficheiros, chaves e rede.
27. **Teste e relatório:** testes automáticos dos pontos críticos (permissões, rate limit, upload, injecção, XSS) e uma tabela final: Achados | Corrigidos | Em aberto, com o ficheiro alterado e a justificação de cada item.

O teste de intrusão anterior (Dezembro de 2026) está em [docs/04-backend.md](docs/04-backend.md#teste-de-segurança-dezembro-de-2026).
