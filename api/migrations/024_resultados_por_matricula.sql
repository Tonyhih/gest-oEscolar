-- Teste de carga (docs/09-teste-de-carga.md): a vista v_resultados_disciplina somava as notas de
-- todas as escolas antes de filtrar. Com 600 000 notas, cada grelha ou pauta lia a tabela notas e as
-- 100 000 matrículas inteiras (~60 ms de CPU por pedido), e a base de dados saturava com ~35 pedidos/s.
--
-- Mesmas colunas, mesmas linhas e mesmas contas da 015; só muda a ordem: parte-se da matrícula e
-- somam-se as notas dessa matrícula (índice notas_matricula_id_disciplina_id_trimestre_key). Assim um
-- filtro por turma_id, matricula_id ou disciplina_id chega às tabelas e lê só as linhas precisas.
CREATE OR REPLACE VIEW v_resultados_disciplina AS
WITH calculadas AS (
  SELECT m.escola_id,
         m.id                                                                           AS matricula_id,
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
  FROM matriculas m
  JOIN turmas t                  ON t.id = m.turma_id
  JOIN classes c                 ON c.id = t.classe_id
  CROSS JOIN LATERAL (
    SELECT n.disciplina_id,
           count(n.mt)                                                             AS trimestres_completos,
           sum(CASE WHEN n.so_mac THEN 3 * n.mac ELSE n.mac + n.npp + n.npt END)   AS soma
    FROM notas n
    WHERE n.matricula_id = m.id
    GROUP BY n.disciplina_id
  ) s
  LEFT JOIN exames e             ON e.matricula_id = m.id AND e.disciplina_id = s.disciplina_id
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

-- A vista lê as matrículas da turma em qualquer estado; o índice matriculas_turma só tem as activas.
CREATE INDEX matriculas_turma_todas ON matriculas (turma_id);
