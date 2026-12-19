-- Dados FICTÍCIOS para o teste de carga (docs/09-teste-de-carga.md). NUNCA correr em produção:
-- recusa-se a correr numa base cujo nome não contenha «carga» ou que já tenha escolas.
-- Cada escola: 2000 alunos em 50 turmas de 40 (7.ª, 8.ª e 9.ª), 12 disciplinas, 60 professores
-- (5 por disciplina, cada um com 10 turmas), director e secretaria. O 1.º trimestre contém hoje.
-- Metade das disciplinas já tem notas do 1.º trimestre (para as leituras serem realistas).
--
--   psql "$URL" -v escolas=50 -v hash="'<hash bcrypt>'" -f carga/gerar-dados.sql
\set ON_ERROR_STOP on
BEGIN;
DO $$ BEGIN
  -- Protecção: só numa base de dados cujo nome contém «carga» (a de produção não contém)
  IF current_database() NOT LIKE '%carga%' THEN RAISE EXCEPTION 'Recusado: a base % não é de carga.', current_database(); END IF;
  IF EXISTS (SELECT 1 FROM escolas) THEN RAISE EXCEPTION 'A base já tem escolas: o gerador de carga só corre numa base vazia.'; END IF;
END $$;

CREATE TEMP TABLE cfg AS SELECT :escolas::int AS escolas, :hash::text AS hash,
  date_trunc('month', current_date - interval '2 months')::date AS t1_inicio, (current_date + 30) AS t1_fim;
CREATE TEMP TABLE disc_cfg (ordem int, sigla text, nome text, chave boolean);
INSERT INTO disc_cfg VALUES (1,'LP','Língua Portuguesa',true),(2,'MAT','Matemática',true),(3,'ING','Inglês',false),
  (4,'BIO','Biologia',false),(5,'FIS','Física',false),(6,'QUI','Química',false),(7,'GEO','Geografia',false),
  (8,'HIS','História',false),(9,'EF','Educação Física',false),(10,'EMC','Educação Moral e Cívica',false),
  (11,'EVP','Educação Visual e Plástica',false),(12,'EL','Educação Laboral',false);

INSERT INTO escolas (codigo, nome, provincia, municipio, natureza, ciclos)
SELECT 'CRG-' || lpad(e::text, 4, '0'), 'Escola Fictícia de Carga n.º ' || e, 'Luanda', 'Viana', 'publica', ARRAY['i_ciclo']
FROM cfg, generate_series(1, cfg.escolas) e;

INSERT INTO anos_lectivos (escola_id, designacao, activo)
SELECT e.id, extract(year FROM c.t1_inicio)::int || '/' || (extract(year FROM c.t1_inicio)::int + 1), true FROM escolas e, cfg c;

INSERT INTO trimestres (escola_id, ano_lectivo_id, numero, inicio, fim, aberto)
SELECT a.escola_id, a.id, n,
  CASE n WHEN 1 THEN c.t1_inicio WHEN 2 THEN c.t1_fim + 15 ELSE c.t1_fim + 115 END,
  CASE n WHEN 1 THEN c.t1_fim    WHEN 2 THEN c.t1_fim + 105 ELSE c.t1_fim + 205 END, n = 1
FROM anos_lectivos a, cfg c, generate_series(1, 3) n;

INSERT INTO utilizadores (escola_id, nome, email, perfil, palavra_passe_hash, trocar_palavra_passe)
SELECT e.id, 'Director ' || e.codigo, 'director@' || lower(e.codigo) || '.carga', 'director', c.hash, false FROM escolas e, cfg c
UNION ALL
SELECT e.id, 'Secretaria ' || e.codigo, 'secretaria@' || lower(e.codigo) || '.carga', 'secretaria', c.hash, false FROM escolas e, cfg c;

INSERT INTO disciplinas (escola_id, sigla, nome) SELECT e.id, d.sigla, d.nome FROM escolas e, disc_cfg d;

INSERT INTO classes (escola_id, codigo, escala_maxima, nota_minima_aprovacao, minimo_negativa)
SELECT e.id, k::text, 20, 10, 7 FROM escolas e, generate_series(7, 9) k;

INSERT INTO planos_curriculares (escola_id, classe_id) SELECT escola_id, id FROM classes;
INSERT INTO plano_disciplinas (escola_id, plano_id, disciplina_id, carga_horaria_semanal, chave)
SELECT p.escola_id, p.id, d.id, 4, dc.chave
FROM planos_curriculares p JOIN disciplinas d ON d.escola_id = p.escola_id JOIN disc_cfg dc ON dc.sigla = d.sigla;

-- 60 professores por escola: o professor n ensina a disciplina ((n-1) / 5) + 1
INSERT INTO utilizadores (escola_id, nome, email, perfil, palavra_passe_hash, trocar_palavra_passe)
SELECT e.id, 'Professor ' || n || ' ' || e.codigo, 'prof' || n || '@' || lower(e.codigo) || '.carga', 'professor', c.hash, false
FROM escolas e, cfg c, generate_series(1, 60) n;
INSERT INTO professores (escola_id, utilizador_id, numero_agente)
SELECT u.escola_id, u.id, 'AG-' || split_part(split_part(u.email, '@', 1), 'prof', 2) FROM utilizadores u WHERE u.perfil = 'professor';
CREATE TEMP TABLE prof_idx AS
SELECT p.id, p.escola_id, split_part(p.numero_agente, '-', 2)::int AS n FROM professores p;
INSERT INTO professor_disciplinas (escola_id, professor_id, disciplina_id)
SELECT pi.escola_id, pi.id, d.id FROM prof_idx pi JOIN disc_cfg dc ON dc.ordem = (pi.n - 1) / 5 + 1
JOIN disciplinas d ON d.escola_id = pi.escola_id AND d.sigla = dc.sigla;

-- 50 turmas por escola (t = 1..50; classe 7, 8 ou 9); o DT é o professor de LP da turma
INSERT INTO turmas (escola_id, ano_lectivo_id, classe_id, nome, turno, capacidade, director_turma_id)
SELECT a.escola_id, a.id, cl.id, 'T' || lpad(t::text, 2, '0'), CASE WHEN t % 2 = 0 THEN 'tarde' ELSE 'manha' END, 40,
  (SELECT id FROM prof_idx WHERE escola_id = a.escola_id AND n = (t - 1) % 5 + 1)
FROM anos_lectivos a, generate_series(1, 50) t
JOIN LATERAL (SELECT id FROM classes WHERE escola_id = a.escola_id AND codigo = (7 + (t - 1) % 3)::text) cl ON true;
CREATE TEMP TABLE turma_idx AS SELECT id, escola_id, ano_lectivo_id, substr(nome, 2)::int AS t FROM turmas;

-- Turma t, disciplina d → professor (d-1)*5 + (t-1)%5 + 1 (cada professor fica com 10 turmas)
INSERT INTO atribuicoes (escola_id, turma_id, disciplina_id, professor_id)
SELECT ti.escola_id, ti.id, d.id, pi.id
FROM turma_idx ti JOIN disc_cfg dc ON true
JOIN disciplinas d ON d.escola_id = ti.escola_id AND d.sigla = dc.sigla
JOIN prof_idx pi ON pi.escola_id = ti.escola_id AND pi.n = (dc.ordem - 1) * 5 + (ti.t - 1) % 5 + 1;

-- 40 alunos por turma, cada um com o seu encarregado e a matrícula
INSERT INTO alunos (escola_id, numero_processo, nome, data_nascimento, sexo, naturalidade)
SELECT ti.escola_id, 'T' || lpad(ti.t::text, 2, '0') || '-' || lpad(k::text, 2, '0'),
  'Aluno ' || k || ' da turma ' || ti.t, make_date(2012 + k % 3, 1 + k % 12, 1 + k % 27), CASE WHEN k % 2 = 0 THEN 'F' ELSE 'M' END, 'Luanda'
FROM turma_idx ti, generate_series(1, 40) k;

INSERT INTO encarregados (escola_id, nome, telefone)
SELECT a.escola_id, 'Encarregado de ' || a.numero_processo, '+244 9' || lpad((row_number() OVER ())::text, 8, '0') FROM alunos a;
INSERT INTO aluno_encarregados (escola_id, aluno_id, encarregado_id, parentesco, principal)
SELECT a.escola_id, a.id, e.id, 'Encarregado(a)', true
FROM alunos a JOIN encarregados e ON e.escola_id = a.escola_id AND e.nome = 'Encarregado de ' || a.numero_processo;

INSERT INTO matriculas (escola_id, aluno_id, turma_id, ano_lectivo_id, tipo)
SELECT a.escola_id, a.id, ti.id, ti.ano_lectivo_id, 'matricula'
FROM alunos a JOIN turma_idx ti ON ti.escola_id = a.escola_id AND ti.t = substr(a.numero_processo, 2, 2)::int;

-- Notas do 1.º trimestre nas disciplinas 1 a 6 (as outras 6 ficam para o teste lançar)
INSERT INTO notas (escola_id, matricula_id, disciplina_id, trimestre, mac, npp, npt, lancada_por, ano)
SELECT m.escola_id, m.id, at.disciplina_id, 1, 8 + (abs(hashtext(m.id::text)) % 12), 8 + (abs(hashtext(m.id::text || 'p')) % 12),
  8 + (abs(hashtext(m.id::text || 't')) % 12), p.utilizador_id, m.ano
FROM matriculas m JOIN atribuicoes at ON at.turma_id = m.turma_id
JOIN disciplinas d ON d.id = at.disciplina_id JOIN disc_cfg dc ON dc.sigla = d.sigla AND dc.ordem <= 6
JOIN professores p ON p.id = at.professor_id;

COMMIT;
ANALYZE;
SELECT (SELECT count(*) FROM escolas) AS escolas, (SELECT count(*) FROM alunos) AS alunos,
       (SELECT count(*) FROM professores) AS professores, (SELECT count(*) FROM notas) AS notas;
