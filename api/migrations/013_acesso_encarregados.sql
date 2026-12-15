-- Contas do portal mais simples para os encarregados de educação:
--  * entrar com o número de telemóvel (o email passa a ser opcional);
--  * a escola entrega um código de activação (papel com QR ou WhatsApp) e o encarregado escolhe a palavra-passe;
--  * o encarregado repõe a palavra-passe sozinho com o código de recuperação;
--  * na mesma escola, o mesmo número de telemóvel é a mesma pessoa (uma conta para todos os educandos);
--  * o encarregado pode pedir o acesso e a secretaria aprova.

-- Telemóvel normalizado: só dígitos, com o indicativo (923 456 789 → 244923456789). A mesma regra está
-- em src/util/telefone.js.
ALTER TABLE utilizadores ALTER COLUMN email DROP NOT NULL;
ALTER TABLE utilizadores ADD COLUMN telefone text;
CREATE UNIQUE INDEX utilizadores_telefone_unico ON utilizadores (telefone) WHERE telefone IS NOT NULL;
ALTER TABLE utilizadores ADD CONSTRAINT utilizador_com_identificador CHECK (email IS NOT NULL OR telefone IS NOT NULL);
-- Código de recuperação da palavra-passe (HMAC; o código só é mostrado uma vez)
ALTER TABLE utilizadores ADD COLUMN recuperacao_hash text;

ALTER TABLE encarregados ADD COLUMN telefone_normalizado text GENERATED ALWAYS AS (
  CASE
    WHEN regexp_replace(telefone, '\D', '', 'g') ~ '^9[0-9]{8}$' THEN '244' || regexp_replace(telefone, '\D', '', 'g')
    WHEN regexp_replace(telefone, '\D', '', 'g') LIKE '00%' THEN substr(regexp_replace(telefone, '\D', '', 'g'), 3)
    ELSE regexp_replace(telefone, '\D', '', 'g')
  END) STORED;
CREATE INDEX encarregados_telefone ON encarregados (escola_id, telefone_normalizado);

-- Fichas repetidas do mesmo encarregado (criadas antes desta versão) ficam todas ligadas à mesma conta
ALTER TABLE encarregados DROP CONSTRAINT encarregados_utilizador_id_key;
CREATE INDEX encarregados_utilizador ON encarregados (utilizador_id);

-- Códigos de activação: só o HMAC fica guardado; valem uma vez e caducam
CREATE TABLE codigos_acesso (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escola_id       uuid NOT NULL REFERENCES escolas (id),
  encarregado_id  uuid NOT NULL,
  codigo_hash     text NOT NULL UNIQUE,
  criado_por      uuid REFERENCES utilizadores (id),
  criado_em       timestamptz NOT NULL DEFAULT now(),
  expira_em       timestamptz NOT NULL,
  usado_em        timestamptz,
  FOREIGN KEY (escola_id, encarregado_id) REFERENCES encarregados (escola_id, id)
);
CREATE INDEX codigos_acesso_encarregado ON codigos_acesso (encarregado_id);

-- Pedidos de acesso feitos pelo próprio encarregado (a secretaria aprova ou recusa)
CREATE TABLE pedidos_acesso (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escola_id      uuid NOT NULL REFERENCES escolas (id),
  aluno_id       uuid NOT NULL,
  nome           text NOT NULL,
  telefone       text NOT NULL,
  estado         text NOT NULL DEFAULT 'pendente' CHECK (estado IN ('pendente', 'aprovado', 'recusado')),
  criado_em      timestamptz NOT NULL DEFAULT now(),
  resolvido_em   timestamptz,
  resolvido_por  uuid REFERENCES utilizadores (id),
  FOREIGN KEY (escola_id, aluno_id) REFERENCES alunos (escola_id, id)
);
CREATE INDEX pedidos_acesso_pendentes ON pedidos_acesso (escola_id) WHERE estado = 'pendente';
