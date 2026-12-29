-- =====================================================================
-- 068 · Facturação electrónica: quem imprimiu cada factura (entrega 10 do módulo)
--
-- A lei manda escrever «original» na primeira impressão e «2.ª via, em conformidade com a original» nas seguintes (Decreto
-- Presidencial 71/25, artigo 7.º). Para o saber, cada PDF entregue fica aqui, numerado: o 1 é o original. O único
-- (documento_id, ordem) impede dois originais, mesmo pedidos ao mesmo tempo.
--
-- O PDF não se guarda: faz-se outra vez a partir da factura, que não muda. O que ele mostra e não está na factura (o aluno, o
-- recibo, o estabelecimento, o programa) copia-se com o original, para uma 2.ª via dizer o mesmo se alguém mudar de nome.
-- =====================================================================

CREATE TABLE fiscal_impressoes (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escola_id     uuid NOT NULL REFERENCES escolas (id),
  documento_id  uuid NOT NULL,
  ordem         integer NOT NULL CHECK (ordem >= 1),
  formato       text NOT NULL CHECK (formato IN ('a4', 'talao')),
  complementos  jsonb CHECK (jsonb_typeof(complementos) = 'object'),   -- só no original
  impresso_por  uuid NOT NULL,
  impresso_em   timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (escola_id, id),
  UNIQUE (documento_id, ordem),
  FOREIGN KEY (escola_id, documento_id) REFERENCES fiscal_documentos (escola_id, id),
  FOREIGN KEY (escola_id, impresso_por) REFERENCES utilizadores (escola_id, id),
  CONSTRAINT fiscal_impressoes_original CHECK ((ordem = 1) = (complementos IS NOT NULL))
);

CREATE TRIGGER fiscal_impressoes_so_insercao  BEFORE UPDATE OR DELETE ON fiscal_impressoes FOR EACH ROW       EXECUTE FUNCTION impedir_alteracao();
CREATE TRIGGER fiscal_impressoes_sem_truncate BEFORE TRUNCATE         ON fiscal_impressoes FOR EACH STATEMENT EXECUTE FUNCTION impedir_truncagem();

ALTER TABLE fiscal_impressoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY escola_do_pedido ON fiscal_impressoes
  USING (escola_id = (SELECT escola_do_pedido())) WITH CHECK (escola_id = (SELECT escola_do_pedido()));
CREATE POLICY plataforma ON fiscal_impressoes TO pjschool_plataforma USING (true) WITH CHECK (true);
