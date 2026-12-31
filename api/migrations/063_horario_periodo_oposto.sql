-- =====================================================================
-- 063 · Aulas no período oposto (RF126, RF127)
--
-- No I e no II Ciclo, a Educação Física dá-se fora do turno da turma: manhã → tarde, tarde → manhã, noite → manhã. A
-- direcção pode pôr lá outras aulas à mão.
-- 1. aulas.oposto diz que a aula é nesse período; aulas.turno continua a ser o da turma (chave para turmas).
-- 2. aulas.periodo, a parte do dia em que a aula acontece mesmo, passa a contar com isso: é o que impede um professor de
--    estar em duas turmas à mesma hora. Ao sábado não há aulas no período oposto.
-- 3. A turma pode ter uma aula no 1.º tempo do seu turno e outra no 1.º tempo do período oposto, no mesmo dia.
-- As aulas que já existem ficam como estão (oposto = false).
-- =====================================================================

ALTER TABLE aulas ADD COLUMN oposto boolean NOT NULL DEFAULT false;
ALTER TABLE aulas ADD CONSTRAINT aulas_oposto_sem_sabado CHECK (NOT oposto OR dia < 6);

DROP INDEX aulas_professor_sem_conflito;
ALTER TABLE aulas DROP COLUMN periodo;
ALTER TABLE aulas ADD COLUMN periodo text GENERATED ALWAYS AS (
  CASE WHEN dia = 6 THEN 'manha' WHEN NOT oposto THEN turno WHEN turno = 'manha' THEN 'tarde' ELSE 'manha' END) STORED;
CREATE UNIQUE INDEX aulas_professor_sem_conflito ON aulas (professor_id, ano_lectivo_id, periodo, dia, tempo);

ALTER TABLE aulas DROP CONSTRAINT aulas_turma_id_dia_tempo_key;
ALTER TABLE aulas ADD CONSTRAINT aulas_turma_sem_conflito UNIQUE (turma_id, dia, oposto, tempo);
