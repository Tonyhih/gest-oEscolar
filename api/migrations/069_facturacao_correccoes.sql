-- =====================================================================
-- 069 · Facturação electrónica: anular e corrigir (entrega 11 do módulo)
--
-- Uma factura emitida nunca muda. Desfaz-se ou corrige-se com outro documento, e as tabelas já o sabiam guardar (064):
--
-- 1. Nota de crédito (NC): anula uma factura inteira ou devolve parte dela. A factura só passa a «anulado» quando a AGT der a
--    nota por válida; até lá, e se a nota for rejeitada, a factura continua a valer.
-- 2. Documento novo no lugar de um rejeitado pela AGT (corrige_documento_id): leva outro número, e o antigo fica como estava.
--
-- As regras estão no domínio (dominio/facturacao/DocumentoFiscal.js). Aqui fica a segunda defesa, para nenhuma nota passar
-- o valor da factura nem corrigir o que não foi rejeitado, mesmo que a aplicação se engane.
--
-- 3. O NIF de um encarregado (fiscal_clientes) passa a poder corrigir-se, mas só enquanto a AGT tiver rejeitado tudo o que
--    se emitiu com ele: era esse o erro. Depois de um documento que conte, continua a não mudar.
-- =====================================================================

-- Uma factura só se anula uma vez. Se a AGT rejeitar a nota, pode sair outra
CREATE UNIQUE INDEX fiscal_documentos_uma_anulacao ON fiscal_documentos (referencia_documento_id)
  WHERE natureza = 'anulacao' AND estado NOT IN ('rejeitado', 'anulado');
-- O ecrã do director procura os rejeitados
CREATE INDEX fiscal_documentos_rejeitados ON fiscal_documentos (escola_id, emitido_em) WHERE estado = 'rejeitado';

-- ---------------------------------------------------------------------
-- O que uma nota de crédito ou uma correcção pode apontar
-- ---------------------------------------------------------------------
CREATE FUNCTION exigir_correccao_fiscal() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  factura fiscal_documentos;
  antigo  fiscal_documentos;
  outras  record;
BEGIN
  IF NEW.tipo = 'NC' THEN
    -- Bloqueada até ao fim da transacção: duas notas ao mesmo tempo somavam cada uma por si
    SELECT * INTO factura FROM fiscal_documentos WHERE id = NEW.referencia_documento_id FOR NO KEY UPDATE;
    IF factura.tipo IS DISTINCT FROM 'FR' AND factura.tipo IS DISTINCT FROM 'FT' THEN
      RAISE EXCEPTION 'A nota de crédito % tem de indicar uma factura.', NEW.numero USING ERRCODE = 'check_violation';
    END IF;
    IF factura.estado <> 'valido' THEN
      RAISE EXCEPTION 'A factura % está em «%»: só uma factura válida leva nota de crédito.', factura.numero, factura.estado USING ERRCODE = 'check_violation';
    END IF;
    IF (NEW.emissor_nif, NEW.ambiente, NEW.formacao, NEW.cliente_nif) IS DISTINCT FROM (factura.emissor_nif, factura.ambiente, factura.formacao, factura.cliente_nif) THEN
      RAISE EXCEPTION 'A nota de crédito % não é da mesma escola, do mesmo cliente ou do mesmo ambiente que a factura %.', NEW.numero, factura.numero USING ERRCODE = 'check_violation';
    END IF;
    SELECT count(*) AS quantas, coalesce(sum(liquido), 0) AS liquido, coalesce(sum(total), 0) AS total INTO outras
      FROM fiscal_documentos WHERE referencia_documento_id = factura.id AND estado NOT IN ('rejeitado', 'anulado');
    IF outras.liquido + NEW.liquido > factura.liquido OR outras.total + NEW.total > factura.total
       OR (NEW.natureza = 'anulacao' AND (outras.quantas > 0 OR NEW.total <> factura.total)) THEN
      RAISE EXCEPTION 'A nota de crédito % não bate certo com o que falta devolver da factura %.', NEW.numero, factura.numero USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  IF NEW.corrige_documento_id IS NOT NULL THEN
    SELECT * INTO antigo FROM fiscal_documentos WHERE id = NEW.corrige_documento_id;
    IF antigo.estado IS DISTINCT FROM 'rejeitado' THEN
      RAISE EXCEPTION 'O documento % só pode substituir um rejeitado pela AGT.', NEW.numero USING ERRCODE = 'check_violation';
    END IF;
    IF (NEW.tipo, NEW.emissor_nif, NEW.ambiente, NEW.pagamento_id, NEW.referencia_documento_id, NEW.natureza)
       IS DISTINCT FROM (antigo.tipo, antigo.emissor_nif, antigo.ambiente, antigo.pagamento_id, antigo.referencia_documento_id, antigo.natureza) THEN
      RAISE EXCEPTION 'O documento % não é do mesmo tipo ou não diz respeito ao mesmo que o %.', NEW.numero, antigo.numero USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER fiscal_documentos_correccao BEFORE INSERT ON fiscal_documentos FOR EACH ROW
  WHEN (NEW.tipo = 'NC' OR NEW.corrige_documento_id IS NOT NULL) EXECUTE FUNCTION exigir_correccao_fiscal();

-- ---------------------------------------------------------------------
-- A da 067, com mais uma condição: só uma nota de crédito válida, da factura toda, a anula
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION guardar_documento_fiscal() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  podem_mudar CONSTANT text[] := ARRAY['estado', 'resumo', 'resumo_anterior', 'chave_id', 'assinatura', 'assinado_em'];
BEGIN
  IF (to_jsonb(NEW) - podem_mudar) IS DISTINCT FROM (to_jsonb(OLD) - podem_mudar)
     OR (OLD.resumo IS NOT NULL AND (NEW.resumo, NEW.resumo_anterior) IS DISTINCT FROM (OLD.resumo, OLD.resumo_anterior)) THEN
    RAISE EXCEPTION 'Um documento fiscal emitido não se altera: corrige-se ou anula-se com outro documento.' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.estado IS DISTINCT FROM OLD.estado THEN
    IF OLD.resumo IS NULL OR NOT (
         (OLD.estado = 'por_assinar' AND NEW.estado = 'por_enviar')
      OR (OLD.estado = 'por_enviar'  AND NEW.estado IN ('enviado', 'parado'))
      OR (OLD.estado = 'parado'      AND NEW.estado = 'por_enviar')
      OR (OLD.estado = 'enviado'     AND NEW.estado IN ('valido', 'rejeitado', 'parado'))
      OR (OLD.estado = 'valido'      AND NEW.estado = 'anulado')) THEN
      PERFORM recusar_transicao('documento fiscal', OLD.estado, NEW.estado);
    END IF;
    IF NEW.estado = 'anulado' AND NOT EXISTS (SELECT 1 FROM fiscal_documentos n WHERE n.referencia_documento_id = NEW.id
                                                AND n.natureza = 'anulacao' AND n.estado = 'valido') THEN
      RAISE EXCEPTION 'O documento fiscal % só se anula com uma nota de crédito válida na AGT.', NEW.numero USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  IF (NEW.chave_id, NEW.assinatura, NEW.assinado_em) IS DISTINCT FROM (OLD.chave_id, OLD.assinatura, OLD.assinado_em) THEN
    IF NEW.estado <> 'por_enviar' OR NOT (OLD.estado = 'por_assinar' OR (OLD.estado = 'parado' AND NEW.chave_id IS DISTINCT FROM OLD.chave_id)) THEN
      RAISE EXCEPTION 'A assinatura de um documento fiscal não se altera.' USING ERRCODE = 'check_violation';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM fiscal_chaves c WHERE c.id = NEW.chave_id AND c.escola_id = NEW.escola_id AND c.nif = NEW.emissor_nif
                     AND c.ambiente = NEW.ambiente AND c.fim IS NULL) THEN
      RAISE EXCEPTION 'O documento fiscal % só se assina com a chave em vigor do NIF que o emitiu.', NEW.numero USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;

-- ---------------------------------------------------------------------
-- O NIF de um encarregado: corrige-se se a AGT rejeitou tudo o que levou esse NIF
-- ---------------------------------------------------------------------
CREATE FUNCTION guardar_cliente_fiscal() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM fiscal_documentos d WHERE d.escola_id = OLD.escola_id AND d.cliente_nif = OLD.nif AND d.estado <> 'rejeitado')
     OR (TG_OP = 'UPDATE' AND (NEW.id, NEW.escola_id, NEW.encarregado_id) IS DISTINCT FROM (OLD.id, OLD.escola_id, OLD.encarregado_id)) THEN
    RAISE EXCEPTION 'O NIF de quem já tem documentos que contam não muda.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN CASE TG_OP WHEN 'DELETE' THEN OLD ELSE NEW END;
END $$;
DROP TRIGGER fiscal_clientes_so_insercao ON fiscal_clientes;
CREATE TRIGGER fiscal_clientes_guardar BEFORE UPDATE OR DELETE ON fiscal_clientes FOR EACH ROW EXECUTE FUNCTION guardar_cliente_fiscal();
