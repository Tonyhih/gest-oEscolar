-- =====================================================================
-- 071 · Facturação electrónica: as regras das escolas (multas, meses adiantados, IVA, papel e recusas)
--
-- 1. Já não há pagamento sem factura por ter multa ou um mês adiantado. O que já se prestou sai numa factura-recibo (FR) e os
--    meses por começar numa factura de adiantamento (FA). Quando cada mês começa sai a FR dele, e uma nota de crédito abate-o
--    na FA (Decreto Presidencial 71/25, artigo 8.º, n.º 10). As duas dizem o mês (mes).
-- 2. Uma factura pode ter várias notas de crédito, e ainda assim anular-se pelo que falta.
-- 3. O que o contabilista ou a AGT ainda não confirmaram fica em fiscal_escolas, e muda-se sem mexer no programa.
-- 4. As refeições podem levar 7%, se a escola confirmar as quatro condições da lei (CIVA, artigo 19.º, n.º 2).
-- 5. Uma factura em papel guarda também o número da autorização da AGT que está no bloco.
-- 6. Uma factura que o encarregado recusou na AGT: porque a recusou, o que se decidiu e a prova.
--
-- As regras estão no domínio (dominio/facturacao). Aqui fica a segunda defesa.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Séries de facturas de adiantamento
-- ---------------------------------------------------------------------
ALTER TABLE fiscal_series DROP CONSTRAINT fiscal_series_tipo_check;
ALTER TABLE fiscal_series ADD CONSTRAINT fiscal_series_tipo_check CHECK (tipo IN ('FR', 'FT', 'RG', 'NC', 'FA'));
ALTER TABLE fiscal_pedidos_series DROP CONSTRAINT fiscal_pedidos_series_tipo_check;
ALTER TABLE fiscal_pedidos_series ADD CONSTRAINT fiscal_pedidos_series_tipo_check CHECK (tipo IN ('FR', 'NC', 'FA'));

-- ---------------------------------------------------------------------
-- As regras de cada escola
-- ---------------------------------------------------------------------
ALTER TABLE fiscal_escolas
  -- A multa por atraso: o IVA do serviço a que diz respeito, a taxa normal, ou fora do IVA
  ADD COLUMN multa_iva             text     NOT NULL DEFAULT 'segue_servico'        CHECK (multa_iva IN ('segue_servico', 'taxa_normal', 'nao_sujeita')),
  -- Os meses pagos antes de começarem: numa factura de adiantamento, ou numa só factura-recibo, se a AGT disser que pode ser
  ADD COLUMN adiantados            text     NOT NULL DEFAULT 'factura_adiantamento' CHECK (adiantados IN ('factura_adiantamento', 'factura_recibo')),
  -- Em Cabinda: a taxa dos bens, em percentagem, e se os serviços levam a taxa do resto do país ou a de Cabinda
  ADD COLUMN cabinda_taxa_bens     smallint NOT NULL DEFAULT 1                      CHECK (cabinda_taxa_bens IN (1, 2)),
  ADD COLUMN cabinda_servicos      text     NOT NULL DEFAULT 'nacional'             CHECK (cabinda_servicos IN ('nacional', 'reduzida')),
  -- A data que a AGT recebe de uma factura que já existia em papel: a do dia em que se regista, ou a do papel
  ADD COLUMN papel_data            text     NOT NULL DEFAULT 'registo'              CHECK (papel_data IN ('registo', 'papel')),
  -- Uma factura certa que o encarregado recusou: mantém-se, com prova, ou anula-se sempre com nota de crédito
  ADD COLUMN recusa_comprador      text     NOT NULL DEFAULT 'mantem'               CHECK (recusa_comprador IN ('mantem', 'exige_nota')),
  -- As condições da taxa de 7% que o director confirmou
  ADD COLUMN restauracao_condicoes text[]   NOT NULL DEFAULT '{}'
    CHECK (restauracao_condicoes <@ ARRAY['imoveis', 'veiculos', 'facturas_electronicas', 'declaracoes']);

ALTER TABLE rubricas DROP CONSTRAINT rubricas_tratamento_iva_check;
ALTER TABLE rubricas ADD CONSTRAINT rubricas_tratamento_iva_check
  CHECK (tratamento_iva IN ('isento_ensino', 'isento_livros', 'isento_transporte', 'taxa_normal', 'taxa_restauracao'));
ALTER TABLE rubricas DROP CONSTRAINT rubricas_isencao_da_operacao;
ALTER TABLE rubricas ADD CONSTRAINT rubricas_isencao_da_operacao CHECK (
  tratamento_iva IS NULL OR tratamento_iva = 'taxa_normal'
  OR (tratamento_iva, tipo_operacao) IN (('isento_ensino', 'SE'), ('isento_livros', 'TB'), ('isento_transporte', 'STP'), ('taxa_restauracao', 'SHS')));

-- ---------------------------------------------------------------------
-- Os documentos
-- ---------------------------------------------------------------------
ALTER TABLE fiscal_documentos DROP CONSTRAINT fiscal_documentos_tipo_check;
ALTER TABLE fiscal_documentos ADD CONSTRAINT fiscal_documentos_tipo_check CHECK (tipo IN ('FR', 'FT', 'NC', 'FA'));
ALTER TABLE fiscal_documentos DROP CONSTRAINT fiscal_documentos_fr_do_pagamento;
ALTER TABLE fiscal_documentos ALTER COLUMN emitido_por DROP NOT NULL;     -- NULL: o enviador, no começo de um mês adiantado
ALTER TABLE fiscal_documentos
  ADD COLUMN adiantamento_documento_id uuid,                              -- na FR de um mês que foi pago adiantado, a FA
  ADD COLUMN mes                       date CHECK (mes = date_trunc('month', mes)::date),  -- nessa FR e na nota de crédito que o abate na FA
  ADD COLUMN origem_autorizacao        text CHECK (length(origem_autorizacao) BETWEEN 1 AND 60),
  ADD FOREIGN KEY (escola_id, adiantamento_documento_id) REFERENCES fiscal_documentos (escola_id, id),
  ADD CONSTRAINT fiscal_documentos_do_pagamento CHECK ((tipo IN ('FR', 'FA')) = (pagamento_id IS NOT NULL)),
  ADD CONSTRAINT fiscal_documentos_mes CHECK (CASE WHEN mes IS NULL THEN adiantamento_documento_id IS NULL
    ELSE (tipo = 'FR') = (adiantamento_documento_id IS NOT NULL) AND (tipo = 'FR' OR natureza = 'rectificacao') END),
  ADD CONSTRAINT fiscal_documentos_quem_emitiu CHECK (emitido_por IS NOT NULL OR mes IS NOT NULL),
  ADD CONSTRAINT fiscal_documentos_autorizacao CHECK ((origem_autorizacao IS NOT NULL) = (origem IS NOT DISTINCT FROM 'M'));
ALTER TABLE fiscal_por_facturar ADD COLUMN origem_autorizacao text;

-- Um pagamento tem no máximo uma factura-recibo e uma factura de adiantamento que contem, e cada mês adiantado uma só factura
DROP INDEX fiscal_documentos_um_por_pagamento;
CREATE UNIQUE INDEX fiscal_documentos_um_por_pagamento ON fiscal_documentos (pagamento_id, tipo) WHERE estado NOT IN ('rejeitado', 'anulado') AND mes IS NULL;
CREATE UNIQUE INDEX fiscal_documentos_um_por_mes ON fiscal_documentos (adiantamento_documento_id, mes) WHERE estado NOT IN ('rejeitado', 'anulado');
CREATE UNIQUE INDEX fiscal_documentos_um_abate_por_mes ON fiscal_documentos (referencia_documento_id, mes) WHERE estado NOT IN ('rejeitado', 'anulado');

-- A da 069, com três diferenças: a FA também leva notas de crédito; uma factura com notas já válidas anula-se pelo que falta; e o
-- documento que substitui um rejeitado é do mesmo mês
CREATE OR REPLACE FUNCTION exigir_correccao_fiscal() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  factura fiscal_documentos;
  antigo  fiscal_documentos;
  outras  record;
BEGIN
  IF NEW.tipo = 'NC' THEN
    -- Bloqueada até ao fim da transacção: duas notas ao mesmo tempo somavam cada uma por si
    SELECT * INTO factura FROM fiscal_documentos WHERE id = NEW.referencia_documento_id FOR NO KEY UPDATE;
    IF factura.tipo IS NULL OR factura.tipo NOT IN ('FR', 'FT', 'FA') OR (NEW.mes IS NOT NULL AND factura.tipo <> 'FA') THEN
      RAISE EXCEPTION 'A nota de crédito % tem de indicar uma factura.', NEW.numero USING ERRCODE = 'check_violation';
    END IF;
    IF factura.estado <> 'valido' THEN
      RAISE EXCEPTION 'A factura % está em «%»: só uma factura válida leva nota de crédito.', factura.numero, factura.estado USING ERRCODE = 'check_violation';
    END IF;
    IF (NEW.emissor_nif, NEW.ambiente, NEW.formacao, NEW.cliente_nif) IS DISTINCT FROM (factura.emissor_nif, factura.ambiente, factura.formacao, factura.cliente_nif) THEN
      RAISE EXCEPTION 'A nota de crédito % não é da mesma escola, do mesmo cliente ou do mesmo ambiente que a factura %.', NEW.numero, factura.numero USING ERRCODE = 'check_violation';
    END IF;
    SELECT count(*) FILTER (WHERE estado <> 'valido') AS por_decidir, coalesce(sum(liquido), 0) AS liquido, coalesce(sum(total), 0) AS total INTO outras
      FROM fiscal_documentos WHERE referencia_documento_id = factura.id AND estado NOT IN ('rejeitado', 'anulado');
    IF outras.liquido + NEW.liquido > factura.liquido OR outras.total + NEW.total > factura.total
       OR (NEW.natureza = 'anulacao' AND (outras.por_decidir > 0 OR outras.total + NEW.total <> factura.total)) THEN
      RAISE EXCEPTION 'A nota de crédito % não bate certo com o que falta devolver da factura %.', NEW.numero, factura.numero USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  IF NEW.adiantamento_documento_id IS NOT NULL THEN
    SELECT * INTO factura FROM fiscal_documentos WHERE id = NEW.adiantamento_documento_id;
    IF factura.tipo IS DISTINCT FROM 'FA' OR factura.estado <> 'valido'
       OR (NEW.pagamento_id, NEW.emissor_nif, NEW.ambiente) IS DISTINCT FROM (factura.pagamento_id, factura.emissor_nif, factura.ambiente) THEN
      RAISE EXCEPTION 'A factura % só pode facturar um mês de uma factura de adiantamento válida, do mesmo pagamento.', NEW.numero USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  IF NEW.corrige_documento_id IS NOT NULL THEN
    SELECT * INTO antigo FROM fiscal_documentos WHERE id = NEW.corrige_documento_id;
    IF antigo.estado IS DISTINCT FROM 'rejeitado' THEN
      RAISE EXCEPTION 'O documento % só pode substituir um rejeitado pela AGT.', NEW.numero USING ERRCODE = 'check_violation';
    END IF;
    IF (NEW.tipo, NEW.emissor_nif, NEW.ambiente, NEW.pagamento_id, NEW.referencia_documento_id, NEW.natureza, NEW.adiantamento_documento_id, NEW.mes)
       IS DISTINCT FROM (antigo.tipo, antigo.emissor_nif, antigo.ambiente, antigo.pagamento_id, antigo.referencia_documento_id, antigo.natureza,
                         antigo.adiantamento_documento_id, antigo.mes) THEN
      RAISE EXCEPTION 'O documento % não é do mesmo tipo ou não diz respeito ao mesmo que o %.', NEW.numero, antigo.numero USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER fiscal_documentos_correccao ON fiscal_documentos;
CREATE TRIGGER fiscal_documentos_correccao BEFORE INSERT ON fiscal_documentos FOR EACH ROW
  WHEN (NEW.tipo = 'NC' OR NEW.corrige_documento_id IS NOT NULL OR NEW.adiantamento_documento_id IS NOT NULL) EXECUTE FUNCTION exigir_correccao_fiscal();

-- ---------------------------------------------------------------------
-- As facturas que o encarregado recusou na AGT
-- ---------------------------------------------------------------------
ALTER TABLE fiscal_diferencas
  ADD COLUMN recusa_motivo   text CHECK (length(recusa_motivo) BETWEEN 3 AND 500),   -- o que ele respondeu
  ADD COLUMN recusa_decisao  text CHECK (recusa_decisao IN ('errada', 'certa')),
  ADD COLUMN recusa_prova    text CHECK (length(recusa_prova) BETWEEN 3 AND 500),    -- a do serviço, quando a factura está certa
  ADD CONSTRAINT fiscal_diferencas_recusa CHECK (
    (recusa_motivo IS NULL OR tipo = 'comprador') AND (recusa_decisao IS NULL OR recusa_motivo IS NOT NULL)
    AND (recusa_prova IS NOT NULL) = (recusa_decisao IS NOT DISTINCT FROM 'certa')
    AND (tipo <> 'comprador' OR (recusa_decisao IS NULL) = (vista_em IS NULL)));
