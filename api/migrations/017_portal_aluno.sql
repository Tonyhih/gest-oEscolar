-- =====================================================================
-- 017 · Portal do aluno
--
--  * O aluno entra com o n.º de processo (o email deixa de ser obrigatório):
--    a escola (secretaria, direcção ou director de turma) dá-lhe um código de
--    activação e ele escolhe a palavra-passe, como o encarregado.
--  * A escola escolhe se o aluno vê as propinas (o encarregado vê sempre).
--  * O professor marca as datas das provas de cada trimestre; o aluno e o
--    encarregado vêem as próximas no portal.
-- =====================================================================

-- Códigos de activação também para alunos: cada código é de um encarregado ou de um aluno
ALTER TABLE codigos_acesso ALTER COLUMN encarregado_id DROP NOT NULL;
ALTER TABLE codigos_acesso ADD COLUMN aluno_id uuid;
ALTER TABLE codigos_acesso ADD FOREIGN KEY (escola_id, aluno_id) REFERENCES alunos (escola_id, id);
ALTER TABLE codigos_acesso ADD CONSTRAINT codigo_de_uma_pessoa CHECK ((encarregado_id IS NULL) <> (aluno_id IS NULL));
CREATE INDEX codigos_acesso_aluno ON codigos_acesso (aluno_id);

-- A conta do aluno pode não ter email nem telefone: entra pelo n.º de processo (alunos.utilizador_id)
ALTER TABLE utilizadores DROP CONSTRAINT utilizador_com_identificador;
ALTER TABLE utilizadores ADD CONSTRAINT utilizador_com_identificador
  CHECK (email IS NOT NULL OR telefone IS NOT NULL OR perfil = 'aluno');

-- O aluno vê as propinas no portal? (por omissão, sim)
ALTER TABLE escolas ADD COLUMN propinas_no_portal_aluno boolean NOT NULL DEFAULT true;

-- Datas das provas: npp = prova do professor (CP1 no técnico), npt = prova trimestral (CP2 no técnico)
CREATE TABLE datas_provas (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escola_id      uuid NOT NULL REFERENCES escolas (id),
  turma_id       uuid NOT NULL,
  disciplina_id  uuid NOT NULL,
  trimestre      smallint NOT NULL CHECK (trimestre BETWEEN 1 AND 3),
  prova          text NOT NULL CHECK (prova IN ('npp', 'npt')),
  data           date NOT NULL,
  marcada_por    uuid REFERENCES utilizadores (id),
  actualizado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (turma_id, disciplina_id, trimestre, prova),
  FOREIGN KEY (escola_id, turma_id) REFERENCES turmas (escola_id, id),
  FOREIGN KEY (escola_id, disciplina_id) REFERENCES disciplinas (escola_id, id)
);
CREATE INDEX datas_provas_turma ON datas_provas (turma_id, data);
