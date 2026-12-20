-- Quadro de honra especial: o que a escola (director, subdirector pedagógico ou secretaria) decide publicar no
-- portal, com as fotografias dos alunos. Um por escola e ano lectivo. Os painéis da app continuam com o quadro
-- de honra calculado, sem fotografias.
-- «alunos» guarda a lista tal como foi publicada (posição, média, turma), para o portal mostrar só o que a escola
-- aprovou, mesmo que as notas mudem depois.
CREATE TABLE quadros_honra (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escola_id       uuid NOT NULL REFERENCES escolas (id),
  ano_lectivo_id  uuid NOT NULL REFERENCES anos_lectivos (id) ON DELETE CASCADE,
  periodo         text NOT NULL CHECK (periodo IN ('1', '2', '3', 'ano')),
  titulo          text NOT NULL CHECK (length(titulo) BETWEEN 3 AND 120),
  alunos          jsonb NOT NULL DEFAULT '[]',
  publicado       boolean NOT NULL DEFAULT false,
  publicado_em    timestamptz,
  publicado_por   uuid REFERENCES utilizadores (id),
  actualizado_por uuid REFERENCES utilizadores (id),
  actualizado_em  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (escola_id, ano_lectivo_id)
);
ALTER TABLE quadros_honra ENABLE ROW LEVEL SECURITY;
CREATE POLICY escola_do_pedido ON quadros_honra
  USING (escola_id = (SELECT escola_do_pedido())) WITH CHECK (escola_id = (SELECT escola_do_pedido()));
CREATE POLICY plataforma ON quadros_honra TO pjschool_plataforma USING (true) WITH CHECK (true);

-- Fotografias dos alunos do quadro especial (só dos alunos do quadro; imagens pequenas, reduzidas no navegador)
CREATE TABLE quadro_honra_fotografias (
  escola_id   uuid NOT NULL REFERENCES escolas (id),
  quadro_id   uuid NOT NULL REFERENCES quadros_honra (id) ON DELETE CASCADE,
  aluno_id    uuid NOT NULL REFERENCES alunos (id) ON DELETE CASCADE,
  tipo        text NOT NULL CHECK (tipo IN ('image/jpeg', 'image/png', 'image/webp')),
  imagem      bytea NOT NULL CHECK (octet_length(imagem) <= 150000),
  enviada_por uuid REFERENCES utilizadores (id),
  enviada_em  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (quadro_id, aluno_id)
);
ALTER TABLE quadro_honra_fotografias ENABLE ROW LEVEL SECURITY;
CREATE POLICY escola_do_pedido ON quadro_honra_fotografias
  USING (escola_id = (SELECT escola_do_pedido())) WITH CHECK (escola_id = (SELECT escola_do_pedido()));
CREATE POLICY plataforma ON quadro_honra_fotografias TO pjschool_plataforma USING (true) WITH CHECK (true);
