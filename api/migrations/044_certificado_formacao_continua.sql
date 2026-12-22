-- Certificado de um curso de formação contínua (DE 479/18, págs. 5025–5026), como a Agregação Pedagógica (c048):
-- os módulos, a modalidade, as classificações e as horas ficam nos dados do documento. Só alarga a lista de ciclos.
ALTER TABLE documentos DROP CONSTRAINT documentos_ciclo_check;
ALTER TABLE documentos ADD CONSTRAINT documentos_ciclo_check
  CHECK (ciclo IS NULL OR ciclo IN ('primario', 'i_ciclo', 'ii_ciclo_geral', 'ii_ciclo_tecnico', 'i_ciclo_tecnico', 'formacao_continua'));
