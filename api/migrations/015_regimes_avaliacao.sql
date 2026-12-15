-- =====================================================================
-- 015 · Regras de avaliação das classes de exame e do ensino técnico
--
-- Ensino geral, classe de exame (6.ª, 9.ª, 12.ª): no 3.º trimestre só há
-- avaliação contínua: MT3 = MAC (sem prova do professor nem prova
-- trimestral). Depois CAP = (MT1 + MT2 + MT3) / 3, a prova final (PF, a
-- nota de exame) e CF = CAP × 0,4 + PF × 0,6.
--
-- Ensino técnico-profissional (2.º ciclo): em todos os trimestres há duas
-- provas do professor, CP1 e CP2, guardadas nas colunas npp e npt:
-- MT = (MAC + CP1 + CP2) / 3, a mesma fórmula. Nas classes normais a nota
-- do ano é MF = (MT1 + MT2 + MT3) / 3; nas de exame, CAP, PF e CF.
--
-- A regra de cada nota fica numa coluna (so_mac), preenchida a partir da
-- classe da turma: a MT continua calculada pela base de dados, sem
-- arredondamentos intermédios.
-- =====================================================================

ALTER TABLE notas ADD COLUMN so_mac boolean NOT NULL DEFAULT false;

-- Classe de exame do ensino geral, 3.º trimestre?
CREATE FUNCTION nota_so_mac(matricula uuid, trimestre smallint) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT trimestre = 3 AND coalesce((
    SELECT c.classe_de_exame AND c.ramo = 'geral'
    FROM matriculas m JOIN turmas t ON t.id = m.turma_id JOIN classes c ON c.id = t.classe_id
    WHERE m.id = matricula), false)
$$;

CREATE FUNCTION definir_so_mac() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.so_mac := nota_so_mac(NEW.matricula_id, NEW.trimestre);
  -- Só com MAC, as provas não contam para a MT (as que já existiam ficam guardadas, para a auditoria)
  RETURN NEW;
END $$;
CREATE TRIGGER notas_so_mac BEFORE INSERT OR UPDATE ON notas FOR EACH ROW EXECUTE FUNCTION definir_so_mac();

-- Se a classe passar a ser (ou deixar de ser) de exame, as MT do 3.º trimestre seguem a regra nova
CREATE FUNCTION classe_actualiza_so_mac() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE notas n SET so_mac = nota_so_mac(n.matricula_id, n.trimestre)
  FROM matriculas m JOIN turmas t ON t.id = m.turma_id
  WHERE n.matricula_id = m.id AND t.classe_id = NEW.id AND n.trimestre = 3;
  RETURN NEW;
END $$;
CREATE TRIGGER classes_so_mac AFTER UPDATE OF classe_de_exame, ramo ON classes
  FOR EACH ROW WHEN (OLD.classe_de_exame IS DISTINCT FROM NEW.classe_de_exame OR OLD.ramo IS DISTINCT FROM NEW.ramo)
  EXECUTE FUNCTION classe_actualiza_so_mac();

-- A MT depende da regra: a vista sai e volta com a soma nova
DROP VIEW v_resultados_disciplina;
ALTER TABLE notas DROP COLUMN mt;
ALTER TABLE notas ADD COLUMN mt numeric GENERATED ALWAYS AS (
  CASE WHEN so_mac THEN mac ELSE (mac + npp + npt) / 3 END) STORED;

-- As notas que já existem seguem a regra (as provas do 3.º trimestre das classes de exame do geral deixam de contar)
UPDATE notas SET so_mac = nota_so_mac(matricula_id, trimestre) WHERE trimestre = 3;

-- Igual à 011, com a soma de cada trimestre = 3 × MT (3 × MAC quando só há MAC), para MFD/CAP = soma / 9
CREATE VIEW v_resultados_disciplina AS
WITH somas AS (
  SELECT n.escola_id, n.matricula_id, n.disciplina_id,
         count(n.mt)                                                             AS trimestres_completos,
         sum(CASE WHEN n.so_mac THEN 3 * n.mac ELSE n.mac + n.npp + n.npt END)   AS soma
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
       CASE WHEN k.nota_calculada IS NOT NULL
            THEN least(k.nota_calculada + coalesce(v.valores, 0), k.escala_maxima) END::smallint AS nota_final,
       k.nota_minima_aprovacao,
       k.classe_de_exame,
       k.chave,
       k.nota_calculada,
       coalesce(v.valores, 0)::smallint                                                AS votos
FROM calculadas k
LEFT JOIN votos_conselho v ON v.matricula_id = k.matricula_id AND v.disciplina_id = k.disciplina_id;
