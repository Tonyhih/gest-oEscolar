-- =====================================================================
-- 065 · Regras das disciplinas no horário (RF131)
--
-- Cada escola escolhe se uma disciplina pode ficar no último tempo do dia: nunca, só sem alternativa (evitar) ou tanto
-- faz (livre). Vazio: vale a regra de origem, pelo nome (RegrasHorario.daDisciplina). As disciplinas que já existem ficam
-- vazias, e por isso com as mesmas regras de antes. Não muda as aulas gravadas nem o que já está publicado.
-- =====================================================================

ALTER TABLE disciplinas ADD COLUMN horario_fim text
  CONSTRAINT disciplinas_horario_fim_check CHECK (horario_fim IN ('nunca', 'evitar', 'livre'));
