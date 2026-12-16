-- Pedidos de documentos à secretaria (declarações, certificados, termos…): uma fila com o estado de cada pedido,
-- para nenhum se perder. pendente → pronto → entregue (ou cancelado). Os pedidos não se apagam.

CREATE TABLE pedidos_documentos (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escola_id       uuid NOT NULL REFERENCES escolas (id),
  aluno_id        uuid NOT NULL,
  tipo            text NOT NULL CHECK (tipo IN ('declaracao_frequencia', 'declaracao_notas', 'certificado', 'termo', 'historico', 'outro')),
  descricao       text CHECK (descricao IS NULL OR length(descricao) <= 300),
  requerente      text CHECK (requerente IS NULL OR length(requerente) <= 120),
  telefone        text CHECK (telefone IS NULL OR length(telefone) <= 30),
  prazo           date,
  estado          text NOT NULL DEFAULT 'pendente' CHECK (estado IN ('pendente', 'pronto', 'entregue', 'cancelado')),
  criado_por      uuid NOT NULL,
  criado_em       timestamptz NOT NULL DEFAULT now(),
  actualizado_em  timestamptz NOT NULL DEFAULT now(),
  pronto_em       timestamptz,
  entregue_em     timestamptz,
  UNIQUE (escola_id, id),
  FOREIGN KEY (escola_id, aluno_id)   REFERENCES alunos (escola_id, id),
  FOREIGN KEY (escola_id, criado_por) REFERENCES utilizadores (escola_id, id),
  CHECK (tipo <> 'outro' OR coalesce(length(descricao), 0) >= 3)
);
CREATE INDEX pedidos_documentos_estado ON pedidos_documentos (escola_id, estado, criado_em);
CREATE TRIGGER pedidos_documentos_actualizado_em BEFORE UPDATE ON pedidos_documentos FOR EACH ROW EXECUTE FUNCTION definir_actualizado_em();
CREATE TRIGGER pedidos_documentos_sem_delete BEFORE DELETE ON pedidos_documentos FOR EACH ROW EXECUTE FUNCTION impedir_alteracao();
