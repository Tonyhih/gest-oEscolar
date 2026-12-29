-- =====================================================================
-- 065 · Facturação electrónica: facturas que ninguém pode alterar (entrega 6 do módulo)
--
-- Duas defesas, porque nenhuma chega sozinha:
--
-- 1. Os gatilhos recusam mudar ou apagar um documento emitido e as suas linhas. Só o estado avança, pelo caminho do domínio
--    (dominio/facturacao/EstadoDocumentoFiscal.js). Tudo o que não está na lista do que pode mudar está protegido, incluindo
--    as colunas que as entregas seguintes acrescentarem: cada uma diz então o que deixa escrever.
-- 2. Quem tem acesso total à base pode desligar um gatilho. Por isso cada documento guarda o resumo (SHA-256) do seu conteúdo
--    e das linhas, junto com o resumo do anterior da mesma série: mudar um só valor deixa de bater certo. A verificação
--    (aplicacao/facturacao/VerificarFacturas.js) refaz as contas todas e grava o resultado em fiscal_verificacoes. Se
--    encontrar uma alteração, a emissão da escola pára até uma verificação voltar a passar.
--
-- O resumo calcula-se na aplicação (dominio/facturacao/ConteudoFiscal.js), não aqui: quem conseguisse mudar uma função da
-- base calava a verificação. A base confirma só que nenhum documento se grava sem resumo, sem linhas ou fora da cadeia.
--
-- Não há documentos anteriores a esta migração: ainda nenhuma rota regista séries, e sem série não se emite.
-- =====================================================================

ALTER TABLE fiscal_documentos
  ADD COLUMN resumo_anterior text CHECK (resumo_anterior ~ '^[0-9a-f]{64}$'),   -- NULL só no primeiro da série
  ADD COLUMN resumo          text CHECK (resumo ~ '^[0-9a-f]{64}$'),            -- NULL só durante a transacção que o emite
  ADD CONSTRAINT fiscal_documentos_resumos CHECK (resumo IS NOT NULL OR resumo_anterior IS NULL);

-- ---------------------------------------------------------------------
-- O documento: grava-se com as linhas, fecha-se com o resumo e daí em diante só muda de estado
-- ---------------------------------------------------------------------
CREATE FUNCTION guardar_documento_fiscal() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (to_jsonb(NEW) - ARRAY['estado', 'resumo', 'resumo_anterior']) IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['estado', 'resumo', 'resumo_anterior'])
     OR (OLD.resumo IS NOT NULL AND (NEW.resumo, NEW.resumo_anterior) IS DISTINCT FROM (OLD.resumo, OLD.resumo_anterior)) THEN
    RAISE EXCEPTION 'Um documento fiscal emitido não se altera: corrige-se ou anula-se com outro documento.' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.estado IS DISTINCT FROM OLD.estado THEN
    IF OLD.resumo IS NULL OR NOT (
         (OLD.estado = 'por_assinar' AND NEW.estado = 'por_enviar')
      OR (OLD.estado = 'por_enviar'  AND NEW.estado IN ('enviado', 'parado'))
      OR (OLD.estado = 'parado'      AND NEW.estado = 'por_enviar')
      OR (OLD.estado = 'enviado'     AND NEW.estado IN ('valido', 'rejeitado'))
      OR (OLD.estado = 'valido'      AND NEW.estado = 'anulado')) THEN
      PERFORM recusar_transicao('documento fiscal', OLD.estado, NEW.estado);
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER fiscal_documentos_guardar BEFORE UPDATE ON fiscal_documentos FOR EACH ROW EXECUTE FUNCTION guardar_documento_fiscal();

-- No fim da transacção, cada documento novo tem de estar fechado e ligado ao anterior da série
CREATE FUNCTION exigir_documento_fiscal_fechado() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  d fiscal_documentos;
  anterior fiscal_documentos;
BEGIN
  SELECT * INTO d FROM fiscal_documentos WHERE id = NEW.id;
  IF d.resumo IS NULL OR NOT EXISTS (SELECT 1 FROM fiscal_linhas WHERE documento_id = d.id) THEN
    RAISE EXCEPTION 'O documento fiscal % não ficou fechado: falta o resumo ou as linhas.', NEW.numero USING ERRCODE = 'check_violation';
  END IF;
  SELECT * INTO anterior FROM fiscal_documentos WHERE serie_id = d.serie_id AND sequencia = d.sequencia - 1;
  IF d.resumo_anterior IS DISTINCT FROM anterior.resumo
     OR (anterior.id IS NULL AND d.sequencia <> (SELECT primeiro FROM fiscal_series WHERE id = d.serie_id)) THEN
    RAISE EXCEPTION 'O documento fiscal % não continua a cadeia da série.', d.numero USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER fiscal_documentos_fechado AFTER INSERT ON fiscal_documentos
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION exigir_documento_fiscal_fechado();

-- ---------------------------------------------------------------------
-- As linhas: entram antes de o documento fechar e nunca mudam
-- ---------------------------------------------------------------------
CREATE FUNCTION guardar_linha_fiscal() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' OR EXISTS (SELECT 1 FROM fiscal_documentos WHERE id = NEW.documento_id AND resumo IS NOT NULL) THEN
    RAISE EXCEPTION 'As linhas de um documento fiscal emitido não se alteram nem se acrescentam.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER fiscal_linhas_guardar BEFORE INSERT OR UPDATE ON fiscal_linhas FOR EACH ROW EXECUTE FUNCTION guardar_linha_fiscal();

-- ---------------------------------------------------------------------
-- O resultado de cada verificação. Só aceita inserções.
-- ---------------------------------------------------------------------
CREATE TABLE fiscal_verificacoes (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escola_id        uuid NOT NULL REFERENCES escolas (id),
  verificada_em    timestamptz NOT NULL DEFAULT clock_timestamp(),
  documentos       integer NOT NULL CHECK (documentos >= 0),          -- quantos se conferiram
  total_problemas  integer NOT NULL CHECK (total_problemas >= 0),
  integra          boolean NOT NULL GENERATED ALWAYS AS (total_problemas = 0) STORED,
  -- Os primeiros problemas: [{ tipo, serie, de, ate }]
  problemas        jsonb NOT NULL CHECK (jsonb_typeof(problemas) = 'array'),
  -- Até onde se conferiu cada série e com que resumo: [{ serie, codigo, sequencia, resumo }]. A verificação seguinte
  -- confirma que esse documento é o mesmo, para apanhar quem tenha refeito a cadeia inteira.
  pontas           jsonb NOT NULL CHECK (jsonb_typeof(pontas) = 'array'),
  UNIQUE (escola_id, id)
);
CREATE INDEX fiscal_verificacoes_ultima ON fiscal_verificacoes (escola_id, verificada_em DESC);
CREATE TRIGGER fiscal_verificacoes_so_insercao BEFORE UPDATE OR DELETE ON fiscal_verificacoes FOR EACH ROW EXECUTE FUNCTION impedir_alteracao();
ALTER TABLE fiscal_verificacoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY escola_do_pedido ON fiscal_verificacoes
  USING (escola_id = (SELECT escola_do_pedido())) WITH CHECK (escola_id = (SELECT escola_do_pedido()));
CREATE POLICY plataforma ON fiscal_verificacoes TO pjschool_plataforma USING (true) WITH CHECK (true);

-- Os gatilhos por linha não correm num TRUNCATE. Uma tabela ainda vazia pode esvaziar-se (os reinícios de dados de teste)
CREATE FUNCTION impedir_truncagem() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE tem_linhas boolean;
BEGIN
  EXECUTE format('SELECT EXISTS (SELECT 1 FROM %I.%I)', TG_TABLE_SCHEMA, TG_TABLE_NAME) INTO tem_linhas;
  IF tem_linhas THEN RAISE EXCEPTION 'A tabela % não se esvazia.', TG_TABLE_NAME; END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER fiscal_series_sem_truncate       BEFORE TRUNCATE ON fiscal_series       FOR EACH STATEMENT EXECUTE FUNCTION impedir_truncagem();
CREATE TRIGGER fiscal_documentos_sem_truncate   BEFORE TRUNCATE ON fiscal_documentos   FOR EACH STATEMENT EXECUTE FUNCTION impedir_truncagem();
CREATE TRIGGER fiscal_linhas_sem_truncate       BEFORE TRUNCATE ON fiscal_linhas       FOR EACH STATEMENT EXECUTE FUNCTION impedir_truncagem();
CREATE TRIGGER fiscal_verificacoes_sem_truncate BEFORE TRUNCATE ON fiscal_verificacoes FOR EACH STATEMENT EXECUTE FUNCTION impedir_truncagem();

-- Com a emissão parada, o pagamento regista-se na mesma e fica por facturar, com o motivo
ALTER TABLE fiscal_por_facturar DROP CONSTRAINT fiscal_por_facturar_motivos_check;
ALTER TABLE fiscal_por_facturar ADD CONSTRAINT fiscal_por_facturar_motivos_check
  CHECK (cardinality(motivos) > 0 AND motivos <@ ARRAY['multa', 'adiantado', 'emissao_parada']);
