-- Avisos da direcção para a equipa da escola (por agora: lembrete aos professores com notas em atraso).
-- Cada aviso é para uma conta; a chave evita repetir o mesmo lembrete no mesmo dia.
CREATE TABLE avisos_equipa (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escola_id     uuid NOT NULL REFERENCES escolas (id),
  utilizador_id uuid NOT NULL REFERENCES utilizadores (id) ON DELETE CASCADE,
  tipo          text NOT NULL,
  titulo        text NOT NULL,
  mensagem      text NOT NULL,
  chave         text NOT NULL,
  criado_por    uuid REFERENCES utilizadores (id),
  criado_em     timestamptz NOT NULL DEFAULT now(),
  lido_em       timestamptz,
  UNIQUE (utilizador_id, chave)
);
CREATE INDEX avisos_equipa_utilizador ON avisos_equipa (utilizador_id, criado_em DESC);
ALTER TABLE avisos_equipa ENABLE ROW LEVEL SECURITY;
CREATE POLICY escola_do_pedido ON avisos_equipa
  USING (escola_id = (SELECT escola_do_pedido())) WITH CHECK (escola_id = (SELECT escola_do_pedido()));
CREATE POLICY plataforma ON avisos_equipa TO pjschool_plataforma USING (true) WITH CHECK (true);
