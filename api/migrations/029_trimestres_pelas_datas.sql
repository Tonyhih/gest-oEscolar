-- Trimestres que abrem e fecham sozinhos pelas datas (análise do painel do director, M4).
--   anos_lectivos.trimestres_pelas_datas: ligado, o trimestre está aberto para notas entre o início e o fim
--     (ou até ao prazo prolongado); desligado, abre-se e fecha-se à mão, como antes (coluna trimestres.aberto).
--     Os anos que já existem ficam como estavam (à mão), para nada mudar sem o director decidir; os novos
--     anos começam pelas datas.
--   trimestres.prolongado_ate: prazo da escola prolongado para lá do fim.
--   prolongamentos_trimestre: prazo prolongado só para uma turma (vale nos dois modos).
ALTER TABLE anos_lectivos ADD COLUMN trimestres_pelas_datas boolean NOT NULL DEFAULT false;
ALTER TABLE anos_lectivos ALTER COLUMN trimestres_pelas_datas SET DEFAULT true;
ALTER TABLE trimestres ADD COLUMN prolongado_ate date;

CREATE TABLE prolongamentos_trimestre (
  escola_id   uuid NOT NULL REFERENCES escolas (id),
  turma_id    uuid NOT NULL REFERENCES turmas (id) ON DELETE CASCADE,
  trimestre   smallint NOT NULL CHECK (trimestre BETWEEN 1 AND 3),
  ate         date NOT NULL,
  criado_por  uuid REFERENCES utilizadores (id),
  criado_em   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (turma_id, trimestre)
);
ALTER TABLE prolongamentos_trimestre ENABLE ROW LEVEL SECURITY;
CREATE POLICY escola_do_pedido ON prolongamentos_trimestre
  USING (escola_id = (SELECT escola_do_pedido())) WITH CHECK (escola_id = (SELECT escola_do_pedido()));
CREATE POLICY plataforma ON prolongamentos_trimestre TO pjschool_plataforma USING (true) WITH CHECK (true);

-- O dia de hoje em Angola (as datas dos trimestres são datas locais)
CREATE FUNCTION hoje_escola() RETURNS date
LANGUAGE sql STABLE AS $$ SELECT (now() AT TIME ZONE 'Africa/Luanda')::date $$;

-- Um trimestre está aberto para notas? Com p_turma, conta também o prazo prolongado dessa turma.
CREATE FUNCTION trimestre_aberto(p_ano uuid, p_numero smallint, p_turma uuid DEFAULT NULL) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN a.trimestres_pelas_datas
           THEN hoje_escola() BETWEEN t.inicio AND GREATEST(t.fim, coalesce(t.prolongado_ate, t.fim), coalesce(p.ate, t.fim))
           ELSE t.aberto OR coalesce(p.ate >= hoje_escola(), false) END
  FROM trimestres t JOIN anos_lectivos a ON a.id = t.ano_lectivo_id
  LEFT JOIN prolongamentos_trimestre p ON p.turma_id = p_turma AND p.trimestre = t.numero
  WHERE t.ano_lectivo_id = p_ano AND t.numero = p_numero
$$;
