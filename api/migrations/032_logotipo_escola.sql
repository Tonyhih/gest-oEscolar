-- Logótipo da escola: uma imagem pequena por escola (reduzida no navegador antes de enviar).
-- Muda-o a direcção da escola (Configuração › Dados da escola) ou o administrador da plataforma (Escolas).
CREATE TABLE escola_logotipos (
  escola_id       uuid PRIMARY KEY REFERENCES escolas (id),
  tipo            text NOT NULL CHECK (tipo IN ('image/jpeg', 'image/png', 'image/webp')),
  imagem          bytea NOT NULL CHECK (octet_length(imagem) <= 150000),
  actualizado_por uuid REFERENCES utilizadores (id),
  actualizado_em  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE escola_logotipos ENABLE ROW LEVEL SECURITY;
CREATE POLICY escola_do_pedido ON escola_logotipos
  USING (escola_id = (SELECT escola_do_pedido())) WITH CHECK (escola_id = (SELECT escola_do_pedido()));
CREATE POLICY plataforma ON escola_logotipos TO pjschool_plataforma USING (true) WITH CHECK (true);
