-- Pedidos de redefinição da palavra-passe do director: a nota de pedido, assinada e carimbada pelo director,
-- que o administrador da plataforma anexa (PDF ou fotografia) quando redefine a palavra-passe.
-- Um registo por redefinição; nunca se apagam (são a prova de que o director a pediu).
CREATE TABLE pedidos_palavra_passe_director (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escola_id     uuid NOT NULL REFERENCES escolas (id),
  director_id   uuid NOT NULL REFERENCES utilizadores (id),
  tipo          text NOT NULL CHECK (tipo IN ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  ficheiro      bytea NOT NULL CHECK (octet_length(ficheiro) BETWEEN 1 AND 800000),
  nome_ficheiro text CHECK (length(nome_ficheiro) <= 200),
  anexado_por   uuid REFERENCES utilizadores (id),
  anexado_em    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX pedidos_palavra_passe_director_escola ON pedidos_palavra_passe_director (escola_id, anexado_em DESC);
ALTER TABLE pedidos_palavra_passe_director ENABLE ROW LEVEL SECURITY;
CREATE POLICY escola_do_pedido ON pedidos_palavra_passe_director
  USING (escola_id = (SELECT escola_do_pedido())) WITH CHECK (escola_id = (SELECT escola_do_pedido()));
CREATE POLICY plataforma ON pedidos_palavra_passe_director TO pjschool_plataforma USING (true) WITH CHECK (true);
