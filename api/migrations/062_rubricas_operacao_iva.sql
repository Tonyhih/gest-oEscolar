-- =====================================================================
-- 062 · Facturação electrónica: o tipo de operação e o IVA de cada rubrica (entrega 2 do módulo)
--
-- Cada linha de uma factura diz à AGT o que é (ensino, bens, transporte…) e que IVA leva. O PJschool só sabia se a
-- rubrica era propina, emolumento ou outro, o que não chega: um uniforme e uma declaração são ambos «outro» ou
-- «emolumento» e têm IVA diferente.
--
-- 1. rubricas.tipo_operacao: o código da AGT (operationType). Ficam só os que uma escola cobra.
-- 2. rubricas.tratamento_iva: como a rubrica é tratada no Regime Geral. Nos outros dois regimes a linha leva sempre a
--    menção do regime, por isso o imposto calcula-se ao facturar (dominio/facturacao/FiscalidadeRubrica.js).
-- 3. rubricas.facturada_em: a primeira vez que saiu numa factura (escreve-a a emissão, entrega 5). Daí em diante o nome
--    não muda: cria-se outra rubrica.
--
-- As rubricas que já existem ficam sem estes dados: é o director que os confirma. Uma rubrica sem eles não pode ser
-- facturada, e a base de dados também o recusa.
-- =====================================================================

ALTER TABLE rubricas
  ADD COLUMN tipo_operacao  text CHECK (tipo_operacao IN ('SE', 'TB', 'STP', 'SHS', 'SG')),
  ADD COLUMN tratamento_iva text CHECK (tratamento_iva IN ('isento_ensino', 'isento_livros', 'isento_transporte', 'taxa_normal')),
  ADD COLUMN facturada_em   timestamptz,
  -- Os dois ou nenhum
  ADD CONSTRAINT rubricas_operacao_e_iva CHECK ((tipo_operacao IS NULL) = (tratamento_iva IS NULL)),
  -- Cada isenção do artigo 12.º do CIVA só serve à sua operação; a taxa normal serve a todas
  ADD CONSTRAINT rubricas_isencao_da_operacao CHECK (
    tratamento_iva IS NULL OR tratamento_iva = 'taxa_normal'
    OR (tratamento_iva, tipo_operacao) IN (('isento_ensino', 'SE'), ('isento_livros', 'TB'), ('isento_transporte', 'STP'))),
  ADD CONSTRAINT rubricas_facturada_completa CHECK (facturada_em IS NULL OR tipo_operacao IS NOT NULL);

CREATE FUNCTION rubrica_facturada_mantem_nome() RETURNS trigger AS $$
BEGIN
  IF OLD.facturada_em IS NOT NULL
     AND (NEW.nome IS DISTINCT FROM OLD.nome OR NEW.facturada_em IS DISTINCT FROM OLD.facturada_em) THEN
    RAISE EXCEPTION 'A rubrica já saiu numa factura: o nome não muda.';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER rubricas_facturada_nome BEFORE UPDATE ON rubricas
  FOR EACH ROW EXECUTE FUNCTION rubrica_facturada_mantem_nome();
