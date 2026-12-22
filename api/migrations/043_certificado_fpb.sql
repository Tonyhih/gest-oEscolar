-- Certificado da Formação Profissional Básica (DE 479/18, pág. 5037): o I Ciclo técnico-profissional, da 7.ª à 9.ª
-- classe, com curso. Só alarga a lista de ciclos dos documentos; os documentos existentes não mudam.
ALTER TABLE documentos DROP CONSTRAINT documentos_ciclo_check;
ALTER TABLE documentos ADD CONSTRAINT documentos_ciclo_check
  CHECK (ciclo IS NULL OR ciclo IN ('primario', 'i_ciclo', 'ii_ciclo_geral', 'ii_ciclo_tecnico', 'i_ciclo_tecnico'));
