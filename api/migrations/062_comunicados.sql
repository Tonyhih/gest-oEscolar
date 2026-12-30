-- Comunicados livres: mensagens escritas pela direcção para uma audiência (toda a escola, um nível, uma
-- turma ou um perfil), com recibos de leitura e, quando é preciso, confirmação. Diferente dos avisos
-- automáticos (notas, faltas, propinas): aqui a direcção escreve o texto e escolhe quem o recebe.
--
-- Isolamento entre escolas (AGENTS.md §9, migração 025): a tabela-mãe tem escola_id, chave composta
-- (escola_id, id) e as políticas escola_do_pedido e plataforma. As tabelas-filhas não têm escola_id;
-- pertencem à escola através da comunicados (o mesmo que avisos_lidos faz com avisos).

CREATE TABLE comunicados (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escola_id           uuid NOT NULL REFERENCES escolas (id),
  autor_id            uuid NOT NULL,
  titulo              text NOT NULL CHECK (length(titulo) BETWEEN 3 AND 120),
  mensagem            text NOT NULL CHECK (length(mensagem) BETWEEN 1 AND 4000),
  estado              text NOT NULL DEFAULT 'rascunho' CHECK (estado IN ('rascunho', 'publicado', 'arquivado')),
  fixado              boolean NOT NULL DEFAULT false,
  requer_confirmacao  boolean NOT NULL DEFAULT false,
  publicar_em         timestamptz,
  criado_em           timestamptz NOT NULL DEFAULT now(),
  publicado_em        timestamptz,
  actualizado_em      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (escola_id, id),
  -- O autor é uma conta da mesma escola (segunda barreira, além da RLS)
  FOREIGN KEY (escola_id, autor_id) REFERENCES utilizadores (escola_id, id)
);
CREATE INDEX comunicados_escola_data ON comunicados (escola_id, criado_em DESC);

-- A quem se dirige o comunicado. Um comunicado pode ter vários destinos (toda a escola, ou várias turmas).
-- «ref» é o alvo conforme o tipo: '' para a escola toda, o código do perfil, o id da turma ou o id da classe
-- (nível). Fica NOT NULL com '' por omissão para poder entrar na chave primária (uma chave não aceita NULL).
CREATE TABLE comunicados_destino (
  comunicado_id  uuid NOT NULL REFERENCES comunicados (id) ON DELETE CASCADE,
  tipo           text NOT NULL CHECK (tipo IN ('escola', 'nivel', 'turma', 'perfil')),
  ref            text NOT NULL DEFAULT '',
  PRIMARY KEY (comunicado_id, tipo, ref),
  -- A escola inteira não leva alvo; os outros tipos levam
  CONSTRAINT comunicados_destino_ref CHECK (tipo = 'escola' OR length(ref) > 0)
);

-- Recibo de leitura: cada conta (direcção, equipa, encarregado ou aluno) marca o comunicado como lido e,
-- se ele o exigir, confirma que o leu.
CREATE TABLE comunicados_lidos (
  comunicado_id  uuid NOT NULL REFERENCES comunicados (id) ON DELETE CASCADE,
  utilizador_id  uuid NOT NULL REFERENCES utilizadores (id),
  lido_em        timestamptz NOT NULL DEFAULT now(),
  confirmado_em  timestamptz,
  PRIMARY KEY (comunicado_id, utilizador_id)
);

-- RLS da tabela-mãe (igual a todas as tabelas com escola_id; há um teste que falha sem isto)
ALTER TABLE comunicados ENABLE ROW LEVEL SECURITY;
CREATE POLICY escola_do_pedido ON comunicados
  USING (escola_id = (SELECT escola_do_pedido())) WITH CHECK (escola_id = (SELECT escola_do_pedido()));
CREATE POLICY plataforma ON comunicados TO pjschool_plataforma USING (true) WITH CHECK (true);

-- RLS das tabelas-filhas: pertencem à escola através da comunicados (como avisos_lidos, migração 025)
ALTER TABLE comunicados_destino ENABLE ROW LEVEL SECURITY;
CREATE POLICY escola_do_pedido ON comunicados_destino
  USING (EXISTS (SELECT 1 FROM comunicados c WHERE c.id = comunicados_destino.comunicado_id))
  WITH CHECK (EXISTS (SELECT 1 FROM comunicados c WHERE c.id = comunicados_destino.comunicado_id));
CREATE POLICY plataforma ON comunicados_destino TO pjschool_plataforma USING (true) WITH CHECK (true);

ALTER TABLE comunicados_lidos ENABLE ROW LEVEL SECURITY;
CREATE POLICY escola_do_pedido ON comunicados_lidos
  USING (EXISTS (SELECT 1 FROM comunicados c WHERE c.id = comunicados_lidos.comunicado_id))
  WITH CHECK (EXISTS (SELECT 1 FROM comunicados c WHERE c.id = comunicados_lidos.comunicado_id));
CREATE POLICY plataforma ON comunicados_lidos TO pjschool_plataforma USING (true) WITH CHECK (true);
