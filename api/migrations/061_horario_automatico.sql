-- =====================================================================
-- 061 · Horário automático (RF119)
--
-- Volta a usar a tabela aulas (006), agora preenchida pelo gerador e não à mão.
-- 1. Todos os turnos têm seis tempos por dia. Ao sábado há aulas só de manhã: as turmas da noite têm sempre, as de
--    dia só nas escolas que o dizem (escolas.aulas_ao_sabado).
-- 2. As horas de cada tempo (tabela tempos) deixam de ser precisas para gravar uma aula.
-- 3. Os dias em que um professor não pode vir à escola ficam em professores_indisponiveis.
-- 4. O que os professores, os alunos e os encarregados vêem é a cópia feita ao publicar (horarios_publicados); as aulas
--    gravadas são o rascunho da direcção.
-- 5. As horas dos tempos de cada turno (RF121) ficam em escolas.horas_tempos; vazio: as sugeridas.
-- =====================================================================

ALTER TABLE escolas ADD COLUMN aulas_ao_sabado boolean NOT NULL DEFAULT false;
ALTER TABLE escolas ADD COLUMN horas_tempos jsonb;   -- { manha|tarde|noite: { inicio, duracao, pausa, intervalo, intervaloDepois } }

ALTER TABLE aulas DROP CONSTRAINT aulas_escola_id_turno_tempo_fkey;

-- A parte do dia em que a aula acontece mesmo: ao sábado, uma aula de uma turma da noite é de manhã. Sem isto, o mesmo
-- professor podia ficar em duas turmas de turnos diferentes à mesma hora de sábado.
ALTER TABLE aulas ADD COLUMN periodo text GENERATED ALWAYS AS (CASE WHEN dia = 6 THEN 'manha' ELSE turno END) STORED;

-- Aulas do horário antigo (retirado) que passam a coincidir ao sábado: fica só uma, para o índice poder existir
DELETE FROM aulas a USING (
  SELECT id, row_number() OVER (PARTITION BY professor_id, ano_lectivo_id, periodo, dia, tempo ORDER BY id) AS n FROM aulas
) r WHERE r.id = a.id AND r.n > 1;

DROP INDEX aulas_professor_sem_conflito;
CREATE UNIQUE INDEX aulas_professor_sem_conflito ON aulas (professor_id, ano_lectivo_id, periodo, dia, tempo);

CREATE TABLE professores_indisponiveis (
  escola_id     uuid NOT NULL REFERENCES escolas (id),
  professor_id  uuid NOT NULL,
  dia           smallint NOT NULL CHECK (dia BETWEEN 1 AND 6),   -- 1 = segunda … 6 = sábado
  PRIMARY KEY (professor_id, dia),
  FOREIGN KEY (escola_id, professor_id) REFERENCES professores (escola_id, id) ON DELETE CASCADE
);
CREATE INDEX professores_indisponiveis_escola ON professores_indisponiveis (escola_id);
ALTER TABLE professores_indisponiveis ENABLE ROW LEVEL SECURITY;
CREATE POLICY escola_do_pedido ON professores_indisponiveis
  USING (escola_id = (SELECT escola_do_pedido())) WITH CHECK (escola_id = (SELECT escola_do_pedido()));
CREATE POLICY plataforma ON professores_indisponiveis TO pjschool_plataforma USING (true) WITH CHECK (true);

CREATE TABLE horarios_publicados (
  escola_id        uuid NOT NULL REFERENCES escolas (id),
  ano_lectivo_id   uuid PRIMARY KEY,
  publicado_em     timestamptz NOT NULL DEFAULT now(),
  publicado_por    uuid,
  aulas            jsonb NOT NULL,   -- [{ turma_id, dia, tempo, disciplina_id, professor_id }], como estavam ao publicar
  FOREIGN KEY (escola_id, ano_lectivo_id) REFERENCES anos_lectivos (escola_id, id) ON DELETE CASCADE,
  FOREIGN KEY (publicado_por) REFERENCES utilizadores (id) ON DELETE SET NULL
);
CREATE INDEX horarios_publicados_escola ON horarios_publicados (escola_id);
ALTER TABLE horarios_publicados ENABLE ROW LEVEL SECURITY;
CREATE POLICY escola_do_pedido ON horarios_publicados
  USING (escola_id = (SELECT escola_do_pedido())) WITH CHECK (escola_id = (SELECT escola_do_pedido()));
CREATE POLICY plataforma ON horarios_publicados TO pjschool_plataforma USING (true) WITH CHECK (true);
