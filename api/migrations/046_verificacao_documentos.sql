-- Código de verificação dos documentos emitidos (decisão 7 de 22/12/2026; DP 227/25, art. 8.º, n.º 3) e a consulta
-- pública que a página de verificação usa. Os documentos emitidos antes ficam sem código (não se alteram).
ALTER TABLE documentos ADD COLUMN codigo_verificacao text
  CHECK (codigo_verificacao IS NULL OR codigo_verificacao ~ '^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$');
CREATE UNIQUE INDEX documentos_codigo_verificacao ON documentos (codigo_verificacao) WHERE codigo_verificacao IS NOT NULL;
-- Os rascunhos não têm valor legal: não levam código
ALTER TABLE documentos ADD CONSTRAINT documentos_rascunho_sem_codigo CHECK (NOT rascunho OR codigo_verificacao IS NULL);

-- A página pública não tem sessão nem escola (a RLS não deixa ver nada). Esta função corre como o dono das tabelas
-- (SECURITY DEFINER, como a 038 e a 039) e devolve só o que a página mostra, de um documento com aquele código:
-- o tipo, o número, a data, a escola, o nome do aluno e, nos certificados, o ciclo, o curso e a média final.
-- Sem o código certo não devolve nada; o código tem 31^12 combinações e a rota tem limite de pedidos.
CREATE FUNCTION verificar_documento(p_codigo text)
RETURNS TABLE (tipo text, ciclo text, numero_texto text, emitido_em timestamptz, escola text, municipio text,
               aluno text, curso text, media_final text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT d.tipo, d.ciclo, d.dados->>'numeroTexto', d.emitido_em, e.nome, e.municipio, a.nome,
         coalesce(d.dados->'curso'->>'nome', d.dados->'matricula'->'curso'->>'nome'),
         CASE WHEN d.tipo = 'certificado' THEN d.dados->>'mediaGeral' END
  FROM documentos d JOIN escolas e ON e.id = d.escola_id JOIN alunos a ON a.id = d.aluno_id
  WHERE d.codigo_verificacao = p_codigo AND NOT d.rascunho
$$;
