-- =====================================================================
-- 067 · Facturação electrónica: a fila e os envios à AGT (entrega 8 do módulo)
--
-- Quem escreve aqui é o enviador (src/enviador.js), um processo à parte da API. Lê a fila nos próprios documentos (os que
-- estão «por enviar») e guarda cada envio antes de o entregar, para uma queda a meio nunca perder nem repetir uma factura:
--
-- 1. fiscal_envios: um pedido à AGT, de um só NIF. O id é o identificador único que segue no pedido, e o corpo nunca muda:
--    se a rede cair sem se saber se a AGT recebeu, entrega-se outra vez o mesmo, e ela devolve a referência original.
-- 2. fiscal_envio_documentos: os documentos de cada envio e o que a AGT disse de cada um. Um documento só pode estar num
--    envio por acabar, e a AGT só o decide uma vez.
-- 3. fiscal_paragens: porque é que os envios de uma escola estão parados (a chave não serve, a escola não aderiu…), até quando.
--
-- Um enviador reserva um envio durante algum tempo (reserva, reservado_ate). Se cair, a reserva passa e outro retoma-o.
--
-- Muda também um caminho do documento: «enviado» pode passar a «parado», quando a AGT recebe o pedido e depois o recusa ou
-- cancela inteiro, sem chegar a decidir os documentos. Assim não se perde o número deles.
-- =====================================================================

CREATE TABLE fiscal_envios (
  id             uuid PRIMARY KEY,                             -- submissionUUID
  escola_id      uuid NOT NULL REFERENCES escolas (id),
  nif            text NOT NULL CHECK (nif ~ '^([0-9]{10}|[0-9]{9}[A-Z]{2}[0-9]{3})$'),
  ambiente       text NOT NULL CHECK (ambiente IN ('simulado', 'testes', 'producao')),
  chave_id       uuid NOT NULL,                                -- a que assinou os documentos
  corpo          text NOT NULL,                                -- o pedido, tal como segue
  criado_em      timestamptz NOT NULL DEFAULT clock_timestamp(),
  estado         text NOT NULL DEFAULT 'por_entregar' CHECK (estado IN ('por_entregar', 'aceite', 'concluido', 'recusado', 'cancelado')),
  referencia     text CHECK (length(referencia) BETWEEN 1 AND 60),  -- a que a AGT deu ao recebê-lo
  aceite_em      timestamptz,
  terminado_em   timestamptz,
  entregas       integer NOT NULL DEFAULT 0,                   -- quantas vezes se tentou entregar
  consultas      integer NOT NULL DEFAULT 0,                   -- quantas vezes se perguntou o resultado
  proxima_em     timestamptz DEFAULT clock_timestamp(),        -- quando se volta a tentar ou a perguntar
  reserva        uuid,
  reservado_ate  timestamptz,
  ultima_falha   text,
  erros          jsonb,                                        -- os do pedido inteiro, se a AGT o recusar
  validos        integer NOT NULL DEFAULT 0 CHECK (validos >= 0),  -- quantos documentos a AGT deu por válidos
  UNIQUE (escola_id, id),
  FOREIGN KEY (escola_id, chave_id) REFERENCES fiscal_chaves (escola_id, id),
  CONSTRAINT fiscal_envios_terminado CHECK ((estado IN ('por_entregar', 'aceite')) = (terminado_em IS NULL) AND (proxima_em IS NULL) = (terminado_em IS NOT NULL)),
  CONSTRAINT fiscal_envios_aceite CHECK (num_nonnulls(referencia, aceite_em) IN (0, 2)
    AND (estado <> 'por_entregar' OR referencia IS NULL) AND (estado NOT IN ('aceite', 'concluido', 'cancelado') OR referencia IS NOT NULL))
);
-- Um de cada vez por NIF: enquanto um não for entregue, as facturas juntam-se para o seguinte em vez de fazerem fila de envios
CREATE UNIQUE INDEX fiscal_envios_um_por_entregar ON fiscal_envios (escola_id, nif, ambiente) WHERE estado = 'por_entregar';
-- Uma chave está provada quando a AGT já aceitou um documento assinado com ela
CREATE INDEX fiscal_envios_chave_provada ON fiscal_envios (chave_id) WHERE validos > 0;
CREATE INDEX fiscal_envios_por_acabar ON fiscal_envios (proxima_em) WHERE terminado_em IS NULL;

CREATE TABLE fiscal_envio_documentos (
  escola_id     uuid NOT NULL REFERENCES escolas (id),
  envio_id      uuid NOT NULL,
  documento_id  uuid NOT NULL,
  -- NULL: por decidir. «Devolvido»: o pedido foi recusado ou cancelado inteiro, e o documento segue noutro
  resultado     text CHECK (resultado IN ('valido', 'valido_com_aviso', 'rejeitado', 'devolvido')),
  erros         jsonb CHECK (jsonb_typeof(erros) = 'array'),   -- [{ codigo, descricao }], com as palavras da AGT
  decidido_em   timestamptz,
  PRIMARY KEY (envio_id, documento_id),
  FOREIGN KEY (escola_id, envio_id)     REFERENCES fiscal_envios (escola_id, id),
  FOREIGN KEY (escola_id, documento_id) REFERENCES fiscal_documentos (escola_id, id),
  CONSTRAINT fiscal_envio_documentos_decidido CHECK ((resultado IS NULL) = (decidido_em IS NULL) AND (resultado <> 'rejeitado' OR jsonb_array_length(erros) > 0))
);
CREATE UNIQUE INDEX fiscal_envio_documentos_um_por_acabar ON fiscal_envio_documentos (documento_id) WHERE resultado IS NULL;
CREATE UNIQUE INDEX fiscal_envio_documentos_uma_decisao   ON fiscal_envio_documentos (documento_id) WHERE resultado <> 'devolvido';

CREATE TABLE fiscal_paragens (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escola_id  uuid NOT NULL REFERENCES escolas (id),
  nif        text NOT NULL,
  ambiente   text NOT NULL CHECK (ambiente IN ('simulado', 'testes', 'producao')),
  -- chave e adesao: resolve-as a escola; programa, serie e tecnico: a equipa do PJschool
  motivo     text NOT NULL CHECK (motivo IN ('chave', 'adesao', 'programa', 'serie', 'tecnico')),
  serie_id   uuid,                                             -- só esta série está parada
  envio_id   uuid,
  codigo     text NOT NULL,
  descricao  text NOT NULL,                                    -- com as palavras da AGT
  inicio     timestamptz NOT NULL DEFAULT clock_timestamp(),
  fim        timestamptz CHECK (fim >= inicio),
  UNIQUE (escola_id, id),
  FOREIGN KEY (escola_id, serie_id) REFERENCES fiscal_series (escola_id, id),
  FOREIGN KEY (escola_id, envio_id) REFERENCES fiscal_envios (escola_id, id),
  CONSTRAINT fiscal_paragens_serie CHECK ((motivo = 'serie') = (serie_id IS NOT NULL))
);
CREATE UNIQUE INDEX fiscal_paragens_uma_por_motivo ON fiscal_paragens (escola_id, nif, ambiente, motivo, serie_id) NULLS NOT DISTINCT WHERE fim IS NULL;

-- O que ainda não chegou ao fim, seja em que passo for. É pouco de cada vez, por muitas facturas que a escola tenha
DROP INDEX fiscal_documentos_por_assinar;
CREATE INDEX fiscal_documentos_por_concluir ON fiscal_documentos (escola_id, emitido_em) WHERE estado IN ('por_assinar', 'por_enviar', 'parado', 'enviado');

-- ---------------------------------------------------------------------
-- O que não muda
-- ---------------------------------------------------------------------
CREATE FUNCTION guardar_envio_fiscal() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  fixas CONSTANT text[] := ARRAY['id', 'escola_id', 'nif', 'ambiente', 'chave_id', 'corpo', 'criado_em'];
  c text;
BEGIN
  FOREACH c IN ARRAY fixas LOOP
    IF to_jsonb(NEW) -> c IS DISTINCT FROM to_jsonb(OLD) -> c THEN
      RAISE EXCEPTION 'Um envio à AGT não se altera: repete-se igual ou faz-se outro.' USING ERRCODE = 'check_violation';
    END IF;
  END LOOP;
  IF OLD.terminado_em IS NOT NULL OR (OLD.referencia IS NOT NULL AND NEW.referencia IS DISTINCT FROM OLD.referencia) THEN
    RAISE EXCEPTION 'Um envio à AGT terminado não se altera, nem a referência que ela deu.' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.estado IS DISTINCT FROM OLD.estado AND NOT (
       (OLD.estado = 'por_entregar' AND NEW.estado IN ('aceite', 'recusado'))
    OR (OLD.estado = 'aceite'       AND NEW.estado IN ('concluido', 'recusado', 'cancelado'))) THEN
    PERFORM recusar_transicao('envio', OLD.estado, NEW.estado);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER fiscal_envios_guardar      BEFORE UPDATE   ON fiscal_envios FOR EACH ROW       EXECUTE FUNCTION guardar_envio_fiscal();
CREATE TRIGGER fiscal_envios_sem_delete   BEFORE DELETE   ON fiscal_envios FOR EACH ROW       EXECUTE FUNCTION impedir_alteracao();
CREATE TRIGGER fiscal_envios_sem_truncate BEFORE TRUNCATE ON fiscal_envios FOR EACH STATEMENT EXECUTE FUNCTION impedir_truncagem();

CREATE FUNCTION guardar_resultado_fiscal() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.resultado IS NOT NULL OR (NEW.escola_id, NEW.envio_id, NEW.documento_id) IS DISTINCT FROM (OLD.escola_id, OLD.envio_id, OLD.documento_id) THEN
    RAISE EXCEPTION 'A resposta da AGT a um documento não se altera.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER fiscal_envio_documentos_guardar      BEFORE UPDATE   ON fiscal_envio_documentos FOR EACH ROW       EXECUTE FUNCTION guardar_resultado_fiscal();
CREATE TRIGGER fiscal_envio_documentos_sem_delete   BEFORE DELETE   ON fiscal_envio_documentos FOR EACH ROW       EXECUTE FUNCTION impedir_alteracao();
CREATE TRIGGER fiscal_envio_documentos_sem_truncate BEFORE TRUNCATE ON fiscal_envio_documentos FOR EACH STATEMENT EXECUTE FUNCTION impedir_truncagem();

CREATE FUNCTION guardar_paragem_fiscal() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (to_jsonb(NEW) - 'fim') IS DISTINCT FROM (to_jsonb(OLD) - 'fim') OR OLD.fim IS NOT NULL OR NEW.fim IS NULL THEN
    RAISE EXCEPTION 'Uma paragem dos envios não se altera: só termina.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER fiscal_paragens_guardar      BEFORE UPDATE   ON fiscal_paragens FOR EACH ROW       EXECUTE FUNCTION guardar_paragem_fiscal();
CREATE TRIGGER fiscal_paragens_sem_delete   BEFORE DELETE   ON fiscal_paragens FOR EACH ROW       EXECUTE FUNCTION impedir_alteracao();
CREATE TRIGGER fiscal_paragens_sem_truncate BEFORE TRUNCATE ON fiscal_paragens FOR EACH STATEMENT EXECUTE FUNCTION impedir_truncagem();

ALTER TABLE fiscal_envios ENABLE ROW LEVEL SECURITY;
CREATE POLICY escola_do_pedido ON fiscal_envios
  USING (escola_id = (SELECT escola_do_pedido())) WITH CHECK (escola_id = (SELECT escola_do_pedido()));
CREATE POLICY plataforma ON fiscal_envios TO pjschool_plataforma USING (true) WITH CHECK (true);
ALTER TABLE fiscal_envio_documentos ENABLE ROW LEVEL SECURITY;
CREATE POLICY escola_do_pedido ON fiscal_envio_documentos
  USING (escola_id = (SELECT escola_do_pedido())) WITH CHECK (escola_id = (SELECT escola_do_pedido()));
CREATE POLICY plataforma ON fiscal_envio_documentos TO pjschool_plataforma USING (true) WITH CHECK (true);
ALTER TABLE fiscal_paragens ENABLE ROW LEVEL SECURITY;
CREATE POLICY escola_do_pedido ON fiscal_paragens
  USING (escola_id = (SELECT escola_do_pedido())) WITH CHECK (escola_id = (SELECT escola_do_pedido()));
CREATE POLICY plataforma ON fiscal_paragens TO pjschool_plataforma USING (true) WITH CHECK (true);

-- A da 066, com «enviado» a poder passar a «parado»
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
