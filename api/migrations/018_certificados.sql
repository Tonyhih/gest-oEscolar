-- Certificados do II Ciclo (geral e técnico-profissional), conforme os modelos do MED.
-- 1) Componente de formação de cada disciplina no plano curricular, para agrupar as disciplinas no certificado:
--    II Ciclo geral: Formação Geral, Formação Específica e Opção;
--    Técnico-profissional: Componente Sociocultural, Científica e Técnica, Tecnológica e Prática.
ALTER TABLE plano_disciplinas ADD COLUMN componente text
  CHECK (componente IS NULL OR componente IN ('geral', 'especifica', 'opcao', 'sociocultural', 'cientifica', 'tecnica'));

-- 2) Nacionalidade do aluno (pedida pelo modelo do I Ciclo). Por omissão, angolana.
ALTER TABLE alunos ADD COLUMN nacionalidade text NOT NULL DEFAULT 'Angolana'
  CHECK (length(nacionalidade) BETWEEN 2 AND 60);

-- 3) Os certificados passam a abranger os quatro ciclos.
ALTER TABLE documentos DROP CONSTRAINT documentos_ciclo_check;
ALTER TABLE documentos ADD CONSTRAINT documentos_ciclo_check
  CHECK (ciclo IS NULL OR ciclo IN ('primario', 'i_ciclo', 'ii_ciclo_geral', 'ii_ciclo_tecnico'));
