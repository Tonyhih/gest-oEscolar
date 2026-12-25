-- =====================================================================
-- 060 · Conselho de notas: acesso mestre do director de turma e voto nas avaliações
--
-- 1. O director (ou o subdirector pedagógico) liberta o acesso mestre do director de turma para o dia do
--    conselho. Só vale nesse dia e com a acta aberta (dominio/conselho/ConselhoNotas.js).
-- 2. O voto leva a nota final à positiva. Deixa de se somar à média: o sistema acrescenta os mesmos valores
--    às avaliações contínuas (AV) dos três trimestres até a nota final, com as contas de sempre, chegar à
--    nota mínima. As provas (NPP, NPT, CP1, CP2, PF) não mudam, e as notas do professor (tabela notas)
--    também não: as avaliações com o voto ficam ao lado, em votos_conselho.
-- =====================================================================

ALTER TABLE conselhos_notas
  ADD COLUMN mestre_dia date,          -- o dia em que o director de turma pode editar notas e votar
  ADD COLUMN mestre_por uuid,          -- quem autorizou
  ADD COLUMN mestre_em  timestamptz,
  ADD CONSTRAINT conselhos_notas_mestre_por_fkey FOREIGN KEY (escola_id, mestre_por) REFERENCES utilizadores (escola_id, id),
  ADD CONSTRAINT conselhos_notas_mestre_completo CHECK (num_nonnulls(mestre_dia, mestre_por, mestre_em) IN (0, 3));

-- acrescimo: os valores somados a cada AV; ajuste_ac: as 5 AV dos 3 trimestres já com o voto (NULL onde não
-- havia nota); ajuste_mac: o MAC de cada trimestre com o voto. Os votos anteriores a esta migração ficam sem
-- ajuste e continuam a somar-se à nota final, como quando foram registados.
ALTER TABLE votos_conselho
  ADD COLUMN acrescimo  numeric(4,2) CHECK (acrescimo > 0),
  ADD COLUMN ajuste_ac  numeric[],
  ADD COLUMN ajuste_mac numeric[],
  ADD CONSTRAINT votos_conselho_ajuste_completo CHECK (num_nonnulls(acrescimo, ajuste_ac, ajuste_mac) IN (0, 3)),
  ADD CONSTRAINT votos_conselho_ajuste_ac_forma CHECK (ajuste_ac IS NULL OR array_dims(ajuste_ac) = '[1:3][1:5]'),
  ADD CONSTRAINT votos_conselho_ajuste_mac_forma CHECK (ajuste_mac IS NULL OR array_dims(ajuste_mac) = '[1:3]');

-- As notas com o voto do conselho, para a mini-pauta final, o mapa geral, os documentos e (com a acta fechada)
-- o portal. Sem voto, são as notas do professor.
CREATE VIEW v_notas_votadas WITH (security_invoker = true) AS
SELECT n.id, n.escola_id, n.matricula_id, n.disciplina_id, n.trimestre, n.ano, n.so_mac,
       CASE WHEN v.ajuste_ac IS NULL THEN n.ac1 ELSE v.ajuste_ac[n.trimestre][1] END AS ac1,
       CASE WHEN v.ajuste_ac IS NULL THEN n.ac2 ELSE v.ajuste_ac[n.trimestre][2] END AS ac2,
       CASE WHEN v.ajuste_ac IS NULL THEN n.ac3 ELSE v.ajuste_ac[n.trimestre][3] END AS ac3,
       CASE WHEN v.ajuste_ac IS NULL THEN n.ac4 ELSE v.ajuste_ac[n.trimestre][4] END AS ac4,
       CASE WHEN v.ajuste_ac IS NULL THEN n.ac5 ELSE v.ajuste_ac[n.trimestre][5] END AS ac5,
       coalesce(v.ajuste_mac[n.trimestre], n.mac)                                    AS mac,
       n.npp, n.npt,
       CASE WHEN v.ajuste_mac IS NULL THEN n.mt
            WHEN n.so_mac THEN v.ajuste_mac[n.trimestre]
            ELSE (v.ajuste_mac[n.trimestre] + n.npp + n.npt) / 3 END                 AS mt,
       v.ajuste_mac IS NOT NULL                                                      AS votada
FROM notas n
LEFT JOIN votos_conselho v ON v.matricula_id = n.matricula_id AND v.disciplina_id = n.disciplina_id;

-- A vista da 026 com as mesmas contas. nota_calculada, mfd e cf continuam a ser sem voto; a nota final de um
-- voto com ajuste sai da mesma fórmula com o MAC ajustado. Colunas novas no fim: mfd_votada e cf_votada.
CREATE OR REPLACE VIEW v_resultados_disciplina WITH (security_invoker = true) AS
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
         coalesce(pd.chave, false)                                                      AS chave,
         -- As mesmas contas com as avaliações do voto (iguais às de cima quando não há voto)
         CASE WHEN s.trimestres_completos = 3 THEN s.soma_votada / 9 END               AS mfd_votada,
         CASE WHEN s.trimestres_completos = 3 AND c.classe_de_exame AND e.nota IS NOT NULL
              THEN (0.4 * s.soma_votada + 5.4 * e.nota) / 9 END                         AS cf_votada
  FROM matriculas m
  JOIN turmas t                  ON t.id = m.turma_id
  JOIN classes c                 ON c.id = t.classe_id
  CROSS JOIN LATERAL (
    SELECT n.disciplina_id,
           count(n.mt)                                                             AS trimestres_completos,
           sum(CASE WHEN n.so_mac THEN 3 * n.mac ELSE n.mac + n.npp + n.npt END)   AS soma,
           sum(CASE WHEN n.so_mac THEN 3 * coalesce(va.ajuste_mac[n.trimestre], n.mac)
                    ELSE coalesce(va.ajuste_mac[n.trimestre], n.mac) + n.npp + n.npt END) AS soma_votada
    FROM notas n
    LEFT JOIN votos_conselho va ON va.matricula_id = n.matricula_id AND va.disciplina_id = n.disciplina_id
    WHERE n.matricula_id = m.id AND n.ano = m.ano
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
       CASE WHEN k.nota_calculada IS NULL THEN NULL
            WHEN v.ajuste_mac IS NOT NULL THEN least(round(CASE WHEN k.classe_de_exame THEN k.cf_votada ELSE k.mfd_votada END), k.escala_maxima)
            ELSE least(k.nota_calculada + coalesce(v.valores, 0), k.escala_maxima) END::smallint AS nota_final,
       k.nota_minima_aprovacao,
       k.classe_de_exame,
       k.chave,
       k.nota_calculada,
       coalesce(v.valores, 0)::smallint                                                AS votos,
       k.mfd_votada,
       k.cf_votada
FROM calculadas k
LEFT JOIN votos_conselho v ON v.matricula_id = k.matricula_id AND v.disciplina_id = k.disciplina_id;
