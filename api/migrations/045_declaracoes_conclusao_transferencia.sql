-- Declarações de conclusão de classe e de transferência (DP 227/25, art. 5.º a)), numeradas como as outras, por
-- escola, tipo e ano. Só alarga a lista de tipos; os documentos existentes não mudam.
ALTER TABLE documentos DROP CONSTRAINT documentos_tipo_check;
ALTER TABLE documentos ADD CONSTRAINT documentos_tipo_check
  CHECK (tipo IN ('certificado', 'declaracao_frequencia', 'declaracao_notas', 'declaracao_conclusao', 'declaracao_transferencia'));
