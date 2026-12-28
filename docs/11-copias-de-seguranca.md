# 11. Cópias de segurança da base de dados

Todos os dias às 02:00 UTC (3h em Luanda), o workflow [`copia-bd.yml`](../.github/workflows/copia-bd.yml)
faz uma cópia da base de dados do Neon com `pg_dump` 18, cifra-a com [age](https://age-encryption.org)
e guarda-a no Cloudflare R2, no bucket privado `pjschool-copias`:

- `diarias/`: as 30 cópias diárias mais recentes;
- `mensais/`: a primeira cópia de cada mês, dos últimos 12 meses.

A cópia tem dados pessoais de menores (Lei n.º 22/11). É cifrada com a **chave pública** do responsável
do projecto, e só a **chave privada**, que fica apenas com ele, a abre. A cópia sem cifra nunca é escrita
em disco no GitHub, e nem o GitHub nem a Cloudflare a conseguem ler. Se a chave privada se perder, as
cópias deixam de se poder abrir.

Se a cópia falhar, o workflow fica vermelho em **Actions** e o GitHub envia um email. O Neon faz
manutenção à quinta entre as 02:00 e as 03:00 UTC, por isso o workflow tenta até 3 vezes, com 5 minutos
de intervalo. O GitHub desliga os workflows agendados de um repositório público ao fim de 60 dias sem
actividade: se isso acontecer, volte a activá-lo em Actions.

## Configuração (uma vez)

1. **Chave de cifra**, no computador do responsável: `age-keygen -o pjschool-chave-copias.txt`.
   O comando mostra a chave pública (`age1…`). O ficheiro é a chave privada: guarde-o em dois sítios
   seguros fora do GitHub (por exemplo, um gestor de palavras-passe e uma pen guardada à parte).
2. **Cloudflare R2:** criar o bucket `pjschool-copias` (privado, sem acesso público) e um token
   *R2 API Token* com permissão *Object Read & Write* só para esse bucket.
3. **GitHub → Settings → Secrets and variables → Actions → New repository secret:**

   | Segredo | Conteúdo |
   |---|---|
   | `BACKUP_DATABASE_URL` | Endereço de ligação do Neon **sem pooler** (Connect → desligar *Connection pooling*), com o dono das tabelas, para a cópia incluir tudo |
   | `BACKUP_AGE_RECIPIENT` | A chave pública `age1…` (nunca a privada) |
   | `R2_ACCOUNT_ID` | O *Account ID* da Cloudflare (página inicial do R2) |
   | `R2_ACCESS_KEY_ID` | O *Access Key ID* do token do R2 |
   | `R2_SECRET_ACCESS_KEY` | O *Secret Access Key* do token do R2 |

4. **Testar:** Actions → *Cópia diária da base de dados* → *Run workflow*. No fim, o registo diz quantas
   tabelas tem a cópia, e o ficheiro aparece em `diarias/` e em `mensais/` no R2.

## Repor uma cópia

Faça-o sempre primeiro numa base de testes, nunca directamente em produção.

1. Descarregar o ficheiro `.dump.age` do R2 (painel da Cloudflare → R2 → `pjschool-copias`).
2. Decifrar, no computador onde está a chave privada:
   ```bash
   age --decrypt --identity pjschool-chave-copias.txt pjschool-AAAA-MM-DD-HHMM.dump.age > copia.dump
   pg_restore --list copia.dump | grep -c 'TABLE DATA'   # confirma que se lê e conta as tabelas
   ```
3. No Neon, criar um ramo de teste (*Branches → Create branch*) e, nesse ramo, uma base de dados vazia
   (*Databases → New database*, por exemplo `teste_reposicao`). Copiar o endereço de ligação dessa base,
   sem pooler.
4. Repor com o `pg_restore` 18:
   ```bash
   pg_restore --no-owner --no-privileges --dbname="$URL_DO_RAMO_DE_TESTE" copia.dump
   ```
5. Confirmar que o número de linhas das tabelas principais e a pauta de uma turma batem certo com a
   produção. Depois, apagar `copia.dump` e o ramo de teste.

Em caso de desastre real, repõe-se da mesma forma num ramo novo do Neon e, depois de verificado,
passa-se a API para esse ramo (ou torna-se esse ramo o principal).

## Teste de reposição mensal

Uma vez por mês, faz-se a reposição acima num ramo de teste do Neon e regista-se o resultado no
relatório mensal de manutenção. A base de produção não é tocada.
