-- Página «Cobrança e palavras-passe» do administrador da plataforma.
-- 1. Definições da plataforma (uma só linha): o preço por aluno que se aplica às escolas sem preço próprio
--    e se o pedido assinado do director é obrigatório para lhe redefinir a palavra-passe.
-- 2. Preço por aluno próprio de uma escola (quando é diferente do da plataforma).
-- 3. Notas de cobrança: o valor que a escola paga pelos alunos matriculados no ano lectivo activo, com o
--    número, a referência, os alunos e o preço do dia em que foi gerada, e o registo de paga ou não paga.
CREATE TABLE plataforma_definicoes (
  id                          boolean PRIMARY KEY DEFAULT true CHECK (id),
  preco_aluno                 numeric(12, 2) NOT NULL DEFAULT 0 CHECK (preco_aluno >= 0),
  pedido_assinado_obrigatorio boolean NOT NULL DEFAULT false,
  actualizado_por             uuid REFERENCES utilizadores (id),
  actualizado_em              timestamptz NOT NULL DEFAULT now()
);
INSERT INTO plataforma_definicoes DEFAULT VALUES;
-- Não pertence a uma escola: só o papel da plataforma a vê
ALTER TABLE plataforma_definicoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY plataforma ON plataforma_definicoes TO pjschool_plataforma USING (true) WITH CHECK (true);

CREATE TABLE cobranca_escolas (
  escola_id       uuid PRIMARY KEY REFERENCES escolas (id),
  preco_aluno     numeric(12, 2) NOT NULL CHECK (preco_aluno >= 0),
  actualizado_por uuid REFERENCES utilizadores (id),
  actualizado_em  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE cobranca_escolas ENABLE ROW LEVEL SECURITY;
CREATE POLICY escola_do_pedido ON cobranca_escolas
  USING (escola_id = (SELECT escola_do_pedido())) WITH CHECK (escola_id = (SELECT escola_do_pedido()));
CREATE POLICY plataforma ON cobranca_escolas TO pjschool_plataforma USING (true) WITH CHECK (true);

CREATE TABLE notas_cobranca (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escola_id               uuid NOT NULL REFERENCES escolas (id),
  ano                     int NOT NULL,
  numero                  int NOT NULL CHECK (numero > 0),
  referencia              text NOT NULL CHECK (length(referencia) BETWEEN 1 AND 120),
  ano_lectivo             text,
  alunos                  int NOT NULL CHECK (alunos > 0),
  preco_aluno             numeric(12, 2) NOT NULL CHECK (preco_aluno > 0),
  total                   numeric(14, 2) NOT NULL,
  observacao              text CHECK (length(observacao) <= 500),
  estado                  text NOT NULL DEFAULT 'por_pagar' CHECK (estado IN ('por_pagar', 'paga')),
  pago_em                 date,
  pagamento_registado_por uuid REFERENCES utilizadores (id),
  pagamento_registado_em  timestamptz,
  emitida_por             uuid REFERENCES utilizadores (id),
  emitida_em              timestamptz NOT NULL DEFAULT now(),
  UNIQUE (ano, numero),
  CHECK (total = round(alunos * preco_aluno, 2)),
  CHECK ((estado = 'paga') = (pago_em IS NOT NULL))
);
CREATE INDEX notas_cobranca_escola ON notas_cobranca (escola_id, emitida_em DESC);
ALTER TABLE notas_cobranca ENABLE ROW LEVEL SECURITY;
CREATE POLICY escola_do_pedido ON notas_cobranca
  USING (escola_id = (SELECT escola_do_pedido())) WITH CHECK (escola_id = (SELECT escola_do_pedido()));
CREATE POLICY plataforma ON notas_cobranca TO pjschool_plataforma USING (true) WITH CHECK (true);
