-- =====================================================================
-- 064 · Turmas com o horário trancado (RF130)
--
-- A direcção tranca uma turma que tem o horário bom: «Gerar de novo» só mexe nas outras. Fica gravado para valer também
-- noutro dia e noutro aparelho. É só uma marca para o gerador: não muda as aulas nem o que já está publicado.
-- As turmas que já existem ficam por trancar.
-- =====================================================================

ALTER TABLE turmas ADD COLUMN horario_trancado boolean NOT NULL DEFAULT false;
