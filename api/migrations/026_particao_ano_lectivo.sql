-- Fase 3 (docs/08-arquitectura-alvo.md): notas e faltas partidas por ano lectivo.
--
-- Com 1000 escolas são ~72 milhões de notas e centenas de milhões de faltas por ano. Com uma partição
-- por ano, cada ano tem tabela e índices próprios: os índices do ano em curso continuam pequenos, a
-- limpeza (VACUUM) não volta a ler os anos fechados e um ano antigo pode ser arquivado (DETACH) sem
-- tocar nos outros.
--
-- A chave da partição é `ano`: o primeiro ano da designação do ano lectivo ('2026/2027' -> 2026).
-- - A matrícula guarda-o (preenchido por um gatilho a partir do ano lectivo).
-- - Cada nota e cada falta guarda o da sua matrícula, e uma chave estrangeira (escola_id, matricula_id, ano)
--   garante que é esse: uma nota nunca fica na partição de outro ano.
-- - Quem insere indica o ano: (SELECT ano FROM matriculas WHERE id = ...). O PostgreSQL escolhe a
--   partição antes dos gatilhos, por isso um gatilho não o pode preencher.
--
-- As partições criam-se para o ano anterior, o actual e os dois seguintes, aqui e em cada publicação
-- (scripts/migrar.js chama criar_particoes_ano). A partição *_outros (DEFAULT) recebe o que vier fora
-- desses anos, para que nenhuma escrita falhe por falta de partição.

-- ---------------------------------------------------------------------------------------------------
-- 1. O ano na matrícula
-- ---------------------------------------------------------------------------------------------------
CREATE FUNCTION ano_da_designacao(designacao text) RETURNS smallint
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$ SELECT left(designacao, 4)::smallint $$;

ALTER TABLE matriculas ADD COLUMN ano smallint;
UPDATE matriculas m SET ano = ano_da_designacao(al.designacao) FROM anos_lectivos al WHERE al.id = m.ano_lectivo_id;
ALTER TABLE matriculas ALTER COLUMN ano SET NOT NULL;
ALTER TABLE matriculas ADD CONSTRAINT matriculas_escola_id_id_ano_key UNIQUE (escola_id, id, ano);

CREATE FUNCTION definir_ano_matricula() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.ano := (SELECT ano_da_designacao(designacao) FROM anos_lectivos WHERE id = NEW.ano_lectivo_id);
  RETURN NEW;
END $$;
CREATE TRIGGER matriculas_ano BEFORE INSERT OR UPDATE OF ano_lectivo_id, ano ON matriculas
  FOR EACH ROW EXECUTE FUNCTION definir_ano_matricula();

-- Mudar o ano de um ano lectivo que já tem matrículas mudaria as notas e as faltas de partição
CREATE FUNCTION impedir_mudar_ano() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF ano_da_designacao(NEW.designacao) <> ano_da_designacao(OLD.designacao)
     AND EXISTS (SELECT 1 FROM matriculas WHERE ano_lectivo_id = NEW.id) THEN
    RAISE EXCEPTION 'O ano lectivo % já tem matrículas: só se pode corrigir a designação sem mudar o ano.', OLD.designacao;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER anos_lectivos_mesmo_ano BEFORE UPDATE OF designacao ON anos_lectivos
  FOR EACH ROW EXECUTE FUNCTION impedir_mudar_ano();

-- ---------------------------------------------------------------------------------------------------
-- 2. As tabelas novas, partidas por ano
-- ---------------------------------------------------------------------------------------------------
-- A vista depende de notas: sai e volta no fim
DROP VIEW v_resultados_disciplina;

ALTER TABLE notas RENAME TO notas_antiga;
ALTER TABLE faltas RENAME TO faltas_antiga;

-- Mesmas colunas, valores por omissão, MT calculada e verificações (CHECK); mais o ano
CREATE TABLE notas (LIKE notas_antiga INCLUDING DEFAULTS INCLUDING GENERATED INCLUDING CONSTRAINTS,
                    ano smallint NOT NULL) PARTITION BY RANGE (ano);
CREATE TABLE faltas (LIKE faltas_antiga INCLUDING DEFAULTS INCLUDING CONSTRAINTS,
                     ano smallint NOT NULL) PARTITION BY RANGE (ano);

-- RLS de uma partição: igual à das tabelas (migração 025). Pelas tabelas notas e faltas aplicam-se as
-- políticas delas; estas protegem quem leia uma partição directamente.
CREATE FUNCTION proteger_particao(tabela text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tabela);
  EXECUTE format('CREATE POLICY escola_do_pedido ON %I USING (escola_id = (SELECT escola_do_pedido())) WITH CHECK (escola_id = (SELECT escola_do_pedido()))', tabela);
  EXECUTE format('CREATE POLICY plataforma ON %I TO pjschool_plataforma USING (true) WITH CHECK (true)', tabela);
END $$;

/** Cria as partições do ano `a` (notas_2026, faltas_2026), se ainda não existirem. */
CREATE FUNCTION criar_particoes_ano(a integer) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  t text;
  p text;
  no_outros boolean;
BEGIN
  IF a NOT BETWEEN 2000 AND 2999 THEN RAISE EXCEPTION 'Ano fora do intervalo: %', a; END IF;
  FOREACH t IN ARRAY ARRAY['notas', 'faltas'] LOOP
    p := format('%s_%s', t, a);
    CONTINUE WHEN to_regclass(p) IS NOT NULL;
    -- Linhas desse ano já na partição DEFAULT impedem a partição nova: ficam onde estão (continuam certas)
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM %I WHERE ano = $1)', t || '_outros') INTO no_outros USING a;
    IF no_outros THEN
      RAISE NOTICE 'Há % de % na partição %_outros: a partição % não foi criada.', t, a, t, p;
      CONTINUE;
    END IF;
    EXECUTE format('CREATE TABLE %I PARTITION OF %I FOR VALUES FROM (%s) TO (%s)', p, t, a, a + 1);
    PERFORM proteger_particao(p);
  END LOOP;
END $$;

CREATE TABLE notas_outros PARTITION OF notas DEFAULT;
CREATE TABLE faltas_outros PARTITION OF faltas DEFAULT;
SELECT proteger_particao('notas_outros');
SELECT proteger_particao('faltas_outros');

-- Os anos que já têm matrículas e os anos à volta do actual
SELECT criar_particoes_ano(a) FROM (
  SELECT DISTINCT ano::int AS a FROM matriculas
  UNION SELECT extract(year FROM now())::int + d FROM generate_series(-1, 2) AS d
) anos ORDER BY a;

-- ---------------------------------------------------------------------------------------------------
-- 3. Os dados, com o ano da matrícula
-- ---------------------------------------------------------------------------------------------------
INSERT INTO notas (id, escola_id, matricula_id, disciplina_id, trimestre, mac, npp, npt, lancada_por,
                   criado_em, actualizado_em, ac1, ac2, ac3, ac4, ac5, so_mac, ano)
SELECT n.id, n.escola_id, n.matricula_id, n.disciplina_id, n.trimestre, n.mac, n.npp, n.npt, n.lancada_por,
       n.criado_em, n.actualizado_em, n.ac1, n.ac2, n.ac3, n.ac4, n.ac5, n.so_mac, m.ano
FROM notas_antiga n JOIN matriculas m ON m.id = n.matricula_id;

INSERT INTO faltas (id, escola_id, matricula_id, disciplina_id, data, trimestre, estado, motivo, registada_por,
                    justificada_por, criado_em, actualizado_em, tipo, ocorrencia, ano)
SELECT f.id, f.escola_id, f.matricula_id, f.disciplina_id, f.data, f.trimestre, f.estado, f.motivo, f.registada_por,
       f.justificada_por, f.criado_em, f.actualizado_em, f.tipo, f.ocorrencia, m.ano
FROM faltas_antiga f JOIN matriculas m ON m.id = f.matricula_id;

DO $$ BEGIN
  IF (SELECT count(*) FROM notas) <> (SELECT count(*) FROM notas_antiga)
     OR (SELECT count(*) FROM faltas) <> (SELECT count(*) FROM faltas_antiga) THEN
    RAISE EXCEPTION 'A cópia das notas ou das faltas não tem as mesmas linhas: a migração foi anulada.';
  END IF;
END $$;

DROP TABLE notas_antiga;
DROP TABLE faltas_antiga;

-- ---------------------------------------------------------------------------------------------------
-- 4. Chaves, índices e gatilhos (o ano entra em todas as chaves únicas, como o PostgreSQL exige; o ano
--    depende da matrícula, por isso as regras são as mesmas de antes)
-- ---------------------------------------------------------------------------------------------------
ALTER TABLE notas
  ADD PRIMARY KEY (id, ano),
  ADD CONSTRAINT notas_matricula_disciplina_trimestre_key UNIQUE (matricula_id, disciplina_id, trimestre, ano),
  ADD CONSTRAINT notas_matricula_fkey FOREIGN KEY (escola_id, matricula_id, ano) REFERENCES matriculas (escola_id, id, ano),
  ADD CONSTRAINT notas_disciplina_fkey FOREIGN KEY (escola_id, disciplina_id) REFERENCES disciplinas (escola_id, id),
  ADD CONSTRAINT notas_lancada_por_fkey FOREIGN KEY (escola_id, lancada_por) REFERENCES utilizadores (escola_id, id);

ALTER TABLE faltas
  ADD PRIMARY KEY (id, ano),
  -- RF35: sem faltas repetidas
  ADD CONSTRAINT faltas_matricula_disciplina_data_key UNIQUE (matricula_id, disciplina_id, data, ano),
  ADD CONSTRAINT faltas_matricula_fkey FOREIGN KEY (escola_id, matricula_id, ano) REFERENCES matriculas (escola_id, id, ano),
  ADD CONSTRAINT faltas_disciplina_fkey FOREIGN KEY (escola_id, disciplina_id) REFERENCES disciplinas (escola_id, id),
  ADD CONSTRAINT faltas_registada_por_fkey FOREIGN KEY (escola_id, registada_por) REFERENCES utilizadores (escola_id, id),
  ADD CONSTRAINT faltas_justificada_por_fkey FOREIGN KEY (escola_id, justificada_por) REFERENCES utilizadores (escola_id, id);
CREATE INDEX faltas_matricula_trimestre ON faltas (matricula_id, trimestre);

CREATE TRIGGER notas_actualizado_em BEFORE UPDATE ON notas FOR EACH ROW EXECUTE FUNCTION definir_actualizado_em();
CREATE TRIGGER notas_sem_delete BEFORE DELETE ON notas FOR EACH ROW EXECUTE FUNCTION impedir_alteracao();
CREATE TRIGGER notas_so_mac BEFORE INSERT OR UPDATE ON notas FOR EACH ROW EXECUTE FUNCTION definir_so_mac();
CREATE TRIGGER faltas_actualizado_em BEFORE UPDATE ON faltas FOR EACH ROW EXECUTE FUNCTION definir_actualizado_em();
CREATE TRIGGER faltas_sem_delete BEFORE DELETE ON faltas FOR EACH ROW EXECUTE FUNCTION impedir_alteracao();

-- RLS (migração 025)
ALTER TABLE notas ENABLE ROW LEVEL SECURITY;
CREATE POLICY escola_do_pedido ON notas USING (escola_id = (SELECT escola_do_pedido())) WITH CHECK (escola_id = (SELECT escola_do_pedido()));
CREATE POLICY plataforma ON notas TO pjschool_plataforma USING (true) WITH CHECK (true);
ALTER TABLE faltas ENABLE ROW LEVEL SECURITY;
CREATE POLICY escola_do_pedido ON faltas USING (escola_id = (SELECT escola_do_pedido())) WITH CHECK (escola_id = (SELECT escola_do_pedido()));
CREATE POLICY plataforma ON faltas TO pjschool_plataforma USING (true) WITH CHECK (true);

-- ---------------------------------------------------------------------------------------------------
-- 5. A vista da 024, igual, com o ano da matrícula: cada matrícula só lê a partição do seu ano
-- ---------------------------------------------------------------------------------------------------
CREATE VIEW v_resultados_disciplina WITH (security_invoker = true) AS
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
       CASE WHEN k.nota_calculada IS NOT NULL
            THEN least(k.nota_calculada + coalesce(v.valores, 0), k.escala_maxima) END::smallint AS nota_final,
       k.nota_minima_aprovacao,
       k.classe_de_exame,
       k.chave,
       k.nota_calculada,
       coalesce(v.valores, 0)::smallint                                                AS votos
FROM calculadas k
LEFT JOIN votos_conselho v ON v.matricula_id = k.matricula_id AND v.disciplina_id = k.disciplina_id;
