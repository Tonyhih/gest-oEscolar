-- =====================================================================
-- 067 · O espaço de cada aula no horário publicado (RF132)
--
-- Os professores, os alunos e os encarregados passam a ver onde é cada aula: o campo, o laboratório, a sala de informática.
-- Os espaços ficam copiados ao publicar, como as aulas: registar outros depois não altera o que eles vêem, até se publicar
-- de novo. Um horário já publicado continua igual, sem espaços.
-- =====================================================================

ALTER TABLE horarios_publicados
  ADD COLUMN espacos jsonb NOT NULL DEFAULT '[]';   -- [{ nome, disciplinas: [{ id, tempos }] }], como estavam ao publicar
