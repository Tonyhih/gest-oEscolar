-- Catálogo nacional dos planos curriculares: cursos, disciplinas e grelhas (tempos semanais por classe),
-- iguais para todas as escolas. As escolas só lêem: ao escolher um curso do catálogo, a escola grava a sua
-- cópia em cursos, disciplinas e planos_curriculares, que continuam a ser dela (e que ela pode mudar).
-- As grelhas vêm de documentos oficiais (MED, INIDE, decretos) e de cópias não oficiais de documentos do MED:
-- cada plano diz de que fonte veio, e a página mostra um selo «Fonte não oficial» quando for o caso.
-- Esta migração só cria as tabelas; os dados entram na seguinte. Não mexe em linhas das escolas.

CREATE TABLE catalogo_fontes (
  codigo      text PRIMARY KEY CHECK (codigo ~ '^[a-z0-9][a-z0-9-]*$'),
  titulo      text NOT NULL,
  url         text CHECK (url IS NULL OR url ~ '^https://'),
  oficial     boolean NOT NULL,
  nota        text
);

CREATE TABLE catalogo_disciplinas (
  codigo           text PRIMARY KEY CHECK (codigo ~ '^[a-z0-9][a-z0-9-]*$'),
  nome             text NOT NULL UNIQUE,
  sigla            text NOT NULL,                 -- sugerida; a escola pode mudá-la na sua cópia
  nomes_originais  text[] NOT NULL DEFAULT '{}'   -- como aparecem nas fontes, antes de unificar os nomes
);

CREATE TABLE catalogo_cursos (
  codigo      text PRIMARY KEY CHECK (codigo ~ '^[a-z0-9][a-z0-9-]*$'),
  nome        text NOT NULL UNIQUE,
  sigla       text NOT NULL,
  ciclo       text NOT NULL CHECK (ciclo IN ('primario', 'i_ciclo', 'ii_ciclo')),
  ramo        text NOT NULL CHECK (ramo IN ('geral', 'tecnico_profissional')),
  area        text,                               -- para agrupar na lista (Saúde, Informática…)
  -- Sem curso na escola: o Primário e o I Ciclo geral têm um plano por classe, sem curso (curso_id NULL)
  com_curso   boolean NOT NULL DEFAULT true,
  pos_laboral boolean NOT NULL DEFAULT false,
  ordem       smallint NOT NULL DEFAULT 0,
  CONSTRAINT catalogo_curso_sem_curso CHECK (com_curso OR (ramo = 'geral' AND ciclo IN ('primario', 'i_ciclo')))
);

-- Uma grelha por curso e classe
CREATE TABLE catalogo_planos (
  curso          text NOT NULL REFERENCES catalogo_cursos (codigo) ON DELETE CASCADE,
  classe_codigo  text NOT NULL REFERENCES classes_catalogo (codigo),
  fonte          text NOT NULL REFERENCES catalogo_fontes (codigo),
  -- Incompleto: a fonte só tem parte da grelha (por exemplo, só a componente técnica, ou sem horas)
  completo       boolean NOT NULL DEFAULT true,
  -- Total da fonte, quando difere da soma das disciplinas (a página mostra o aviso)
  total_fonte    smallint CHECK (total_fonte > 0),
  nota           text,
  PRIMARY KEY (curso, classe_codigo)
);

CREATE TABLE catalogo_plano_disciplinas (
  curso                  text NOT NULL,
  classe_codigo          text NOT NULL,
  disciplina             text NOT NULL REFERENCES catalogo_disciplinas (codigo),
  carga_horaria_semanal  smallint CHECK (carga_horaria_semanal > 0),
  componente             text CHECK (componente IS NULL OR componente IN ('geral', 'especifica', 'opcao', 'sociocultural', 'cientifica', 'tecnica')),
  chave                  boolean NOT NULL DEFAULT false,
  nome_original          text,
  ordem                  smallint NOT NULL DEFAULT 0,
  PRIMARY KEY (curso, classe_codigo, disciplina),
  FOREIGN KEY (curso, classe_codigo) REFERENCES catalogo_planos (curso, classe_codigo) ON DELETE CASCADE
);

-- De onde veio cada curso e disciplina da escola (para trazer só as do plano e mostrar as diferenças).
-- NULL nos que a escola criou à mão, como até agora.
ALTER TABLE cursos ADD COLUMN catalogo_curso text REFERENCES catalogo_cursos (codigo);
ALTER TABLE disciplinas ADD COLUMN catalogo_disciplina text REFERENCES catalogo_disciplinas (codigo);
CREATE UNIQUE INDEX cursos_catalogo_unico ON cursos (escola_id, catalogo_curso) WHERE catalogo_curso IS NOT NULL;
CREATE UNIQUE INDEX disciplinas_catalogo_unico ON disciplinas (escola_id, catalogo_disciplina) WHERE catalogo_disciplina IS NOT NULL;

-- O catálogo não é de uma escola: todos o lêem (também sem escola no pedido); a API não o altera
-- (permissoes.js retira-lhe a escrita, como no catálogo das classes). Com a RLS ligada e só uma política de
-- leitura, uma escrita por engano também não passaria.
ALTER TABLE catalogo_fontes ENABLE ROW LEVEL SECURITY;
CREATE POLICY leitura ON catalogo_fontes FOR SELECT USING (true);
ALTER TABLE catalogo_disciplinas ENABLE ROW LEVEL SECURITY;
CREATE POLICY leitura ON catalogo_disciplinas FOR SELECT USING (true);
ALTER TABLE catalogo_cursos ENABLE ROW LEVEL SECURITY;
CREATE POLICY leitura ON catalogo_cursos FOR SELECT USING (true);
ALTER TABLE catalogo_planos ENABLE ROW LEVEL SECURITY;
CREATE POLICY leitura ON catalogo_planos FOR SELECT USING (true);
ALTER TABLE catalogo_plano_disciplinas ENABLE ROW LEVEL SECURITY;
CREATE POLICY leitura ON catalogo_plano_disciplinas FOR SELECT USING (true);
