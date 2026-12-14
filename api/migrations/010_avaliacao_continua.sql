-- =====================================================================
-- 010 · Avaliação contínua: 5 notas por trimestre (AC1–AC5)
--
-- O MAC deixa de ser lançado à mão: é a média ponderada das avaliações
-- contínuas lançadas, com os pesos definidos pela direcção para cada classe
-- (por omissão 20% cada). Se faltar alguma, os pesos das lançadas são
-- reajustados (divide-se pela soma dos pesos usados).
--
-- As notas antigas, sem AC, mantêm o MAC que foi lançado.
-- =====================================================================

-- Pesos das 5 avaliações contínuas, em percentagem (soma 100; um peso 0 deixa a AC de fora)
ALTER TABLE classes ADD COLUMN pesos_ac smallint[] NOT NULL DEFAULT '{20,20,20,20,20}'
  CHECK (cardinality(pesos_ac) = 5
         AND coalesce(pesos_ac[1] + pesos_ac[2] + pesos_ac[3] + pesos_ac[4] + pesos_ac[5], 0) = 100
         AND least(pesos_ac[1], pesos_ac[2], pesos_ac[3], pesos_ac[4], pesos_ac[5]) >= 0);

ALTER TABLE notas
  ADD COLUMN ac1 numeric(4,2) CHECK (ac1 BETWEEN 0 AND 20),
  ADD COLUMN ac2 numeric(4,2) CHECK (ac2 BETWEEN 0 AND 20),
  ADD COLUMN ac3 numeric(4,2) CHECK (ac3 BETWEEN 0 AND 20),
  ADD COLUMN ac4 numeric(4,2) CHECK (ac4 BETWEEN 0 AND 20),
  ADD COLUMN ac5 numeric(4,2) CHECK (ac5 BETWEEN 0 AND 20);

-- MAC ponderado: média das AC lançadas, com os pesos reajustados; NULL se não houver nenhuma
-- (ou se as lançadas tiverem todas peso 0). Calculado em numeric, sem arredondar.
CREATE FUNCTION mac_ponderada(acs numeric[], pesos smallint[]) RETURNS numeric
LANGUAGE sql IMMUTABLE AS $$
  SELECT sum(x.a * x.p) / nullif(sum(x.p), 0)
  FROM unnest(acs, pesos) AS x(a, p)
  WHERE x.a IS NOT NULL
$$;

-- O MAC ponderado pode ter mais de 2 casas decimais (ex.: 37/3). Para a MT e a MFD
-- continuarem sem arredondamentos intermédios, o MAC passa a numeric sem escala fixa.
-- A vista e a coluna gerada mt dependem de mac: saem e voltam iguais.
DROP VIEW v_resultados_disciplina;
ALTER TABLE notas DROP COLUMN mt;
ALTER TABLE notas ALTER COLUMN mac TYPE numeric;
ALTER TABLE notas ADD COLUMN mt numeric GENERATED ALWAYS AS ((mac + npp + npt) / 3) STORED;

-- Igual à 001_inicial.sql
CREATE VIEW v_resultados_disciplina AS
WITH somas AS (
  SELECT n.escola_id, n.matricula_id, n.disciplina_id,
         count(n.mt)                       AS trimestres_completos,
         sum(n.mac + n.npp + n.npt)        AS soma
  FROM notas n
  GROUP BY n.escola_id, n.matricula_id, n.disciplina_id
)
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
       END::smallint                                                                  AS nota_final,
       c.nota_minima_aprovacao,
       c.classe_de_exame,
       coalesce(pd.chave, false)                                                      AS chave
FROM somas s
JOIN matriculas m              ON m.id = s.matricula_id
JOIN turmas t                  ON t.id = m.turma_id
JOIN classes c                 ON c.id = t.classe_id
LEFT JOIN exames e             ON e.matricula_id = s.matricula_id AND e.disciplina_id = s.disciplina_id
LEFT JOIN planos_curriculares p ON p.classe_id = t.classe_id AND p.curso_id IS NOT DISTINCT FROM t.curso_id
LEFT JOIN plano_disciplinas pd  ON pd.plano_id = p.id AND pd.disciplina_id = s.disciplina_id;
