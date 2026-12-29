-- =====================================================================
-- 066 · Facturação electrónica: a chave de cada escola e a assinatura das facturas (entrega 7 do módulo)
--
-- 1. fiscal_chaves: a chave privada com que a escola assina, que a AGT lhe dá. Fica cifrada com a chave pública do cofre
--    (infra/facturacao/CofreFechado.js): nem a API, que a recebe, nem quem copie a base a consegue abrir. Só a abre quem
--    tem a chave privada do cofre, que nunca está aqui nem no processo da API. Uma chave não muda nem se apaga: termina,
--    e entra outra.
-- 2. Em fiscal_documentos, a versão do programa que emitiu (entra no resumo, como o resto do documento) e a assinatura:
--    com que chave, quando e o texto. A assinatura fica fora do resumo porque vem depois de o documento fechar; protege-se
--    a si própria, e a verificação confere-a.
--
-- A assinatura escreve-se uma vez, ao passar de «por assinar» a «por enviar». A única outra ocasião é um documento parado
-- cuja chave foi trocada antes de seguir: assina-se de novo com a que vale. Depois de enviado, nunca mais.
--
-- Como na 065, não há documentos anteriores: ainda nenhuma rota regista séries.
-- =====================================================================

CREATE TABLE fiscal_chaves (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escola_id          uuid NOT NULL REFERENCES escolas (id),
  -- A chave é de um NIF: se a escola mudar de NIF, os documentos do antigo continuam a pedir a dele
  nif                text NOT NULL CHECK (nif ~ '^([0-9]{10}|[0-9]{9}[A-Z]{2}[0-9]{3})$'),
  ambiente           text NOT NULL CHECK (ambiente IN ('simulado', 'testes', 'producao')),
  publica            text NOT NULL,                                            -- SPKI em base64: confere as assinaturas
  impressao_digital  text NOT NULL CHECK (impressao_digital ~ '^[0-9a-f]{64}$'), -- SHA-256 da pública
  -- A privada, cifrada com AES-256-GCM; a chave dessa cifra vai cifrada para o cofre (RSA-OAEP)
  cofre              text NOT NULL CHECK (cofre ~ '^[0-9a-f]{64}$'),           -- qual cofre a abre
  chave_envolvida    bytea NOT NULL,
  vetor              bytea NOT NULL CHECK (length(vetor) = 12),
  marca              bytea NOT NULL CHECK (length(marca) = 16),
  cifrado            bytea NOT NULL,
  registada_por      uuid,
  inicio             timestamptz NOT NULL DEFAULT clock_timestamp(),
  fim                timestamptz,                                              -- NULL: é a que vale
  UNIQUE (escola_id, id),
  FOREIGN KEY (escola_id, registada_por) REFERENCES utilizadores (escola_id, id),
  CONSTRAINT fiscal_chaves_fim CHECK (fim >= inicio),
  -- As de ensaio cria-as o programa; as da AGT traz sempre alguém da escola
  CONSTRAINT fiscal_chaves_de_ensaio CHECK ((ambiente = 'simulado') = (registada_por IS NULL))
);
CREATE UNIQUE INDEX fiscal_chaves_uma_activa ON fiscal_chaves (escola_id, nif, ambiente) WHERE fim IS NULL;

CREATE FUNCTION guardar_chave_fiscal() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (to_jsonb(NEW) - 'fim') IS DISTINCT FROM (to_jsonb(OLD) - 'fim') OR OLD.fim IS NOT NULL OR NEW.fim IS NULL THEN
    RAISE EXCEPTION 'Uma chave de facturação não se altera: termina e entra outra.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER fiscal_chaves_guardar      BEFORE UPDATE   ON fiscal_chaves FOR EACH ROW       EXECUTE FUNCTION guardar_chave_fiscal();
CREATE TRIGGER fiscal_chaves_sem_delete   BEFORE DELETE   ON fiscal_chaves FOR EACH ROW       EXECUTE FUNCTION impedir_alteracao();
CREATE TRIGGER fiscal_chaves_sem_truncate BEFORE TRUNCATE ON fiscal_chaves FOR EACH STATEMENT EXECUTE FUNCTION impedir_truncagem();

ALTER TABLE fiscal_chaves ENABLE ROW LEVEL SECURITY;
CREATE POLICY escola_do_pedido ON fiscal_chaves
  USING (escola_id = (SELECT escola_do_pedido())) WITH CHECK (escola_id = (SELECT escola_do_pedido()));
CREATE POLICY plataforma ON fiscal_chaves TO pjschool_plataforma USING (true) WITH CHECK (true);

-- ---------------------------------------------------------------------
-- A assinatura no documento
-- ---------------------------------------------------------------------
ALTER TABLE fiscal_documentos
  ADD COLUMN versao_programa text NOT NULL CHECK (length(versao_programa) BETWEEN 1 AND 30),
  ADD COLUMN chave_id        uuid,
  ADD COLUMN assinatura      text CHECK (assinatura ~ '^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$'),  -- JWS compacto
  ADD COLUMN assinado_em     timestamptz,
  ADD FOREIGN KEY (escola_id, chave_id) REFERENCES fiscal_chaves (escola_id, id),
  ADD CONSTRAINT fiscal_documentos_assinatura CHECK (num_nonnulls(chave_id, assinatura, assinado_em) = CASE estado WHEN 'por_assinar' THEN 0 ELSE 3 END);
-- O que o enviador procura, sem passar por todas as facturas da escola
CREATE INDEX fiscal_documentos_por_assinar ON fiscal_documentos (escola_id, emitido_em) WHERE estado IN ('por_assinar', 'parado');

-- A da 065, com as colunas da assinatura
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
      OR (OLD.estado = 'enviado'     AND NEW.estado IN ('valido', 'rejeitado'))
      OR (OLD.estado = 'valido'      AND NEW.estado = 'anulado')) THEN
      PERFORM recusar_transicao('documento fiscal', OLD.estado, NEW.estado);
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
