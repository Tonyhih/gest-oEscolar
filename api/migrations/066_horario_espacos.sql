-- =====================================================================
-- 066 · Espaços da escola no horário (RF132)
--
-- O campo, os laboratórios e a sala de informática: cada escola regista os seus, quantas turmas lá cabem ao mesmo tempo
-- e que disciplinas os usam. O gerador, as mudanças à mão, gravar e publicar nunca passam desse número.
-- 1. Uma disciplina usa um só espaço (chave de espacos_disciplinas). Dois campos iguais são um espaço para 2 turmas.
-- 2. espacos_disciplinas.tempos: quantos tempos por semana, em cada turma, são nesse espaço. Vazio: todos.
-- Uma escola sem espaços registados fica como estava. Não muda as aulas gravadas nem o que já está publicado.
-- =====================================================================

CREATE TABLE espacos (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escola_id   uuid NOT NULL REFERENCES escolas (id),
  nome        text NOT NULL CHECK (length(trim(nome)) BETWEEN 1 AND 60),
  capacidade  smallint NOT NULL CHECK (capacidade BETWEEN 1 AND 20),   -- turmas ao mesmo tempo
  UNIQUE (escola_id, id)
);
CREATE UNIQUE INDEX espacos_nome_unico ON espacos (escola_id, lower(trim(nome)));
ALTER TABLE espacos ENABLE ROW LEVEL SECURITY;
CREATE POLICY escola_do_pedido ON espacos
  USING (escola_id = (SELECT escola_do_pedido())) WITH CHECK (escola_id = (SELECT escola_do_pedido()));
CREATE POLICY plataforma ON espacos TO pjschool_plataforma USING (true) WITH CHECK (true);

CREATE TABLE espacos_disciplinas (
  escola_id      uuid NOT NULL REFERENCES escolas (id),
  disciplina_id  uuid PRIMARY KEY,
  espaco_id      uuid NOT NULL,
  tempos         smallint CHECK (tempos BETWEEN 1 AND 12),
  FOREIGN KEY (escola_id, disciplina_id) REFERENCES disciplinas (escola_id, id) ON DELETE CASCADE,
  FOREIGN KEY (escola_id, espaco_id) REFERENCES espacos (escola_id, id) ON DELETE CASCADE
);
CREATE INDEX espacos_disciplinas_espaco ON espacos_disciplinas (escola_id, espaco_id);
ALTER TABLE espacos_disciplinas ENABLE ROW LEVEL SECURITY;
CREATE POLICY escola_do_pedido ON espacos_disciplinas
  USING (escola_id = (SELECT escola_do_pedido())) WITH CHECK (escola_id = (SELECT escola_do_pedido()));
CREATE POLICY plataforma ON espacos_disciplinas TO pjschool_plataforma USING (true) WITH CHECK (true);
