-- =====================================================================
-- 011 · Conselho de notas (fim do ano lectivo) e desistências
--
-- No conselho de notas, o director de turma e os professores revêem as
-- notas finais da turma e podem votar valores a um aluno numa disciplina.
-- O voto soma-se à nota final calculada (sem passar a escala da classe).
-- O director de turma regista os votos e fecha a acta; depois de fechada,
-- só o director a reabre, com justificação.
-- =====================================================================

-- Desistência: a matrícula deixa de estar activa, sem ser anulada (erro) nem transferida
ALTER TABLE matriculas DROP CONSTRAINT matriculas_estado_check;
ALTER TABLE matriculas ADD CONSTRAINT matriculas_estado_check
  CHECK (estado IN ('activa', 'anulada', 'transferida', 'concluida', 'desistente'));
ALTER TABLE matricula_historico DROP CONSTRAINT matricula_historico_accao_check;
ALTER TABLE matricula_historico ADD CONSTRAINT matricula_historico_accao_check
  CHECK (accao IN ('criar', 'confirmar', 'mudar_turma', 'anular', 'concluir', 'desistir'));

-- Um conselho de notas por turma (a turma já pertence a um ano lectivo)
CREATE TABLE conselhos_notas (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escola_id       uuid NOT NULL,
  turma_id        uuid NOT NULL UNIQUE,
  estado          text NOT NULL DEFAULT 'aberto' CHECK (estado IN ('aberto', 'fechado')),
  data            date NOT NULL,
  presentes       uuid[] NOT NULL DEFAULT '{}',   -- professores presentes (professores.id)
  observacoes     text,
  aberto_por      uuid NOT NULL,
  fechado_por     uuid,
  fechado_em      timestamptz,
  criado_em       timestamptz NOT NULL DEFAULT now(),
  actualizado_em  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (escola_id, id),
  FOREIGN KEY (escola_id, turma_id)    REFERENCES turmas (escola_id, id),
  FOREIGN KEY (escola_id, aberto_por)  REFERENCES utilizadores (escola_id, id),
  FOREIGN KEY (escola_id, fechado_por) REFERENCES utilizadores (escola_id, id),
  CHECK ((estado = 'fechado') = (fechado_em IS NOT NULL))
);

-- Votos: valores somados à nota final de um aluno numa disciplina
CREATE TABLE votos_conselho (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escola_id       uuid NOT NULL,
  conselho_id     uuid NOT NULL,
  matricula_id    uuid NOT NULL,
  disciplina_id   uuid NOT NULL,
  valores         smallint NOT NULL CHECK (valores BETWEEN 1 AND 20),
  justificacao    text,
  registado_por   uuid NOT NULL,
  criado_em       timestamptz NOT NULL DEFAULT now(),
  actualizado_em  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (matricula_id, disciplina_id),           -- um voto por aluno e disciplina
  FOREIGN KEY (escola_id, conselho_id)   REFERENCES conselhos_notas (escola_id, id),
  FOREIGN KEY (escola_id, matricula_id)  REFERENCES matriculas (escola_id, id),
  FOREIGN KEY (escola_id, disciplina_id) REFERENCES disciplinas (escola_id, id),
  FOREIGN KEY (escola_id, registado_por) REFERENCES utilizadores (escola_id, id)
);
CREATE INDEX votos_conselho_conselho ON votos_conselho (conselho_id);

-- Com a acta fechada, os votos não mudam (nem por SQL directo)
CREATE FUNCTION votos_so_com_conselho_aberto() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  cid uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.conselho_id ELSE NEW.conselho_id END;
BEGIN
  IF (SELECT estado FROM conselhos_notas WHERE id = cid) <> 'aberto' THEN
    RAISE EXCEPTION 'O conselho de notas está fechado: os votos não podem ser alterados.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER votos_conselho_aberto BEFORE INSERT OR UPDATE OR DELETE ON votos_conselho
  FOR EACH ROW EXECUTE FUNCTION votos_so_com_conselho_aberto();

-- A nota final passa a incluir os votos (até à escala da classe).
-- Colunas novas no fim: nota_calculada (sem votos) e votos.
CREATE OR REPLACE VIEW v_resultados_disciplina AS
WITH somas AS (
  SELECT n.escola_id, n.matricula_id, n.disciplina_id,
         count(n.mt)                       AS trimestres_completos,
         sum(n.mac + n.npp + n.npt)        AS soma
  FROM notas n
  GROUP BY n.escola_id, n.matricula_id, n.disciplina_id
),
calculadas AS (
  SELECT s.escola_id,
         s.matricula_id,
         s.disciplina_id,
         m.turma_id,
         s.trimestres_completos,
         CASE WHEN s.trimestres_completos = 3 THEN s.soma / 9 END                      AS mfd,
         e.nota                                                                         AS exame,
         CASE WHEN s.trimestres_completos = 3 AND c.classe_de_exame AND e.nota IS NOT NULL
              THEN (0.4 * s.soma + 5.4 * e.nota) / 9 END                                AS cf,
         CASE
           WHEN s.trimestres_completos < 3 THEN NULL
           WHEN c.classe_de_exame THEN round((0.4 * s.soma + 5.4 * e.nota) / 9)        -- NULL até haver exame
           ELSE round(s.soma / 9)
         END::smallint                                                                  AS nota_calculada,
         c.nota_minima_aprovacao,
         c.classe_de_exame,
         c.escala_maxima,
         coalesce(pd.chave, false)                                                      AS chave
  FROM somas s
  JOIN matriculas m              ON m.id = s.matricula_id
  JOIN turmas t                  ON t.id = m.turma_id
  JOIN classes c                 ON c.id = t.classe_id
  LEFT JOIN exames e             ON e.matricula_id = s.matricula_id AND e.disciplina_id = s.disciplina_id
  LEFT JOIN planos_curriculares p ON p.classe_id = t.classe_id AND p.curso_id IS NOT DISTINCT FROM t.curso_id
  LEFT JOIN plano_disciplinas pd  ON pd.plano_id = p.id AND pd.disciplina_id = s.disciplina_id
)
SELECT k.escola_id,
       k.matricula_id,
       k.disciplina_id,
       k.turma_id,
       k.trimestres_completos,
       k.mfd,
       k.exame,
       k.cf,
       -- least() ignora NULL: sem nota calculada, a nota final fica NULL (não a escala)
       CASE WHEN k.nota_calculada IS NOT NULL
            THEN least(k.nota_calculada + coalesce(v.valores, 0), k.escala_maxima) END::smallint AS nota_final,
       k.nota_minima_aprovacao,
       k.classe_de_exame,
       k.chave,
       k.nota_calculada,
       coalesce(v.valores, 0)::smallint                                                AS votos
FROM calculadas k
LEFT JOIN votos_conselho v ON v.matricula_id = k.matricula_id AND v.disciplina_id = k.disciplina_id;
