-- =====================================================================
-- 063 · Facturação electrónica: as séries e a numeração (entrega 4 do módulo)
--
-- Cada factura leva um número seguido, sem saltos nem repetidos, de uma série que a AGT deu à escola para um tipo de
-- documento, um ano civil e um estabelecimento. O número dá-se na mesma transacção que grava o documento, com a linha
-- da série bloqueada (aplicacao/facturacao/Numeracao.js): se a emissão falhar a meio, nada fica e o número não se perde.
-- Uma sequência do PostgreSQL não serve, porque não volta atrás.
--
-- As regras estão no domínio (dominio/facturacao/Serie.js e EstadoSerie.js). Os gatilhos são a segunda defesa, contra
-- um script ou uma correcção à mão: o próximo número só avança de um em um, o que a AGT autorizou não muda, uma série
-- fechada não volta a abrir e nenhuma série se apaga.
--
-- Ainda não se emite nada: os documentos vêm na migração seguinte do módulo.
-- =====================================================================

CREATE TABLE fiscal_series (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escola_id           uuid NOT NULL REFERENCES escolas (id),
  estabelecimento_id  uuid NOT NULL,
  -- Com que NIF e em que ambiente a série foi pedida: se a escola mudar de um deles, a série deixa de servir
  nif                 text NOT NULL CHECK (nif ~ '^([0-9]{10}|[0-9]{9}[A-Z]{2}[0-9]{3})$'),
  ambiente            text NOT NULL CHECK (ambiente IN ('simulado', 'testes', 'producao')),
  tipo                text NOT NULL CHECK (tipo IN ('FR', 'FT', 'RG', 'NC')),
  ano                 integer NOT NULL CHECK (ano BETWEEN 2025 AND 2999),
  -- Só para quando não há ligação à AGT
  contingencia        boolean NOT NULL DEFAULT false,
  -- Só para aprender a usar o módulo: os documentos dela não são facturas
  formacao            boolean NOT NULL DEFAULT false,
  codigo              text NOT NULL CHECK (codigo ~ '^[A-Za-z0-9]{3,60}$'),
  primeiro            integer NOT NULL CHECK (primeiro >= 1),
  ultimo              integer NOT NULL,
  proximo             integer NOT NULL,
  -- Os códigos da AGT: aberta, em utilização, fechada
  estado              text NOT NULL DEFAULT 'A' CHECK (estado IN ('A', 'U', 'F')),
  -- O momento do último número dado: o relógio do servidor não pode andar para trás
  ultima_emissao_em   timestamptz,
  -- O que a AGT respondeu ao pedido da série, tal como veio
  resposta_agt        jsonb,
  registada_por       uuid,
  registada_em        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (escola_id, id),
  FOREIGN KEY (escola_id, estabelecimento_id) REFERENCES fiscal_estabelecimentos (escola_id, id),
  FOREIGN KEY (escola_id, registada_por) REFERENCES utilizadores (escola_id, id),
  CONSTRAINT fiscal_series_numeros CHECK (ultimo >= primeiro AND proximo BETWEEN primeiro AND ultimo::bigint + 1),
  CONSTRAINT fiscal_series_uso CHECK (
    (proximo = primeiro) = (ultima_emissao_em IS NULL)
    AND (estado <> 'A' OR proximo = primeiro) AND (estado <> 'U' OR proximo > primeiro)),
  CONSTRAINT fiscal_series_uma_marca CHECK (NOT (contingencia AND formacao))
);

-- Uma só série por fechar para cada uso: quem emite nunca tem de escolher entre duas
CREATE UNIQUE INDEX fiscal_series_uma_aberta
  ON fiscal_series (escola_id, ambiente, nif, estabelecimento_id, tipo, ano, contingencia, formacao) WHERE estado <> 'F';

-- O mesmo NIF pode ter duas escolas no PJschool, e para a AGT o número é do NIF: a mesma série nas duas daria números
-- repetidos. O índice vale entre escolas, mesmo com a RLS (que as esconde uma da outra).
CREATE UNIQUE INDEX fiscal_series_codigo_do_nif ON fiscal_series (ambiente, nif, codigo);

CREATE FUNCTION guardar_serie_fiscal() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Uma série fiscal não se apaga: fecha-se.' USING ERRCODE = 'check_violation';
  END IF;
  IF (to_jsonb(NEW) - ARRAY['proximo', 'estado', 'ultima_emissao_em'])
     IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['proximo', 'estado', 'ultima_emissao_em']) THEN
    RAISE EXCEPTION 'O que a AGT autorizou numa série fiscal não muda.' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.estado IS DISTINCT FROM OLD.estado AND NOT (
       (OLD.estado = 'A' AND NEW.estado IN ('U', 'F')) OR (OLD.estado = 'U' AND NEW.estado = 'F')) THEN
    PERFORM recusar_transicao('série', OLD.estado, NEW.estado);
  END IF;
  IF NEW.proximo = OLD.proximo THEN
    IF NEW.ultima_emissao_em IS DISTINCT FROM OLD.ultima_emissao_em THEN
      RAISE EXCEPTION 'O momento do último número de uma série fiscal só muda com um número novo.' USING ERRCODE = 'check_violation';
    END IF;
  ELSIF NEW.proximo <> OLD.proximo + 1 OR NEW.estado <> 'U' THEN
    RAISE EXCEPTION 'Os números de uma série fiscal dão-se um a um, por ordem.' USING ERRCODE = 'check_violation';
  ELSIF NEW.ultima_emissao_em < OLD.ultima_emissao_em THEN
    RAISE EXCEPTION 'A hora é anterior à do último número da série fiscal.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER fiscal_series_guardar BEFORE UPDATE OR DELETE ON fiscal_series
  FOR EACH ROW EXECUTE FUNCTION guardar_serie_fiscal();

ALTER TABLE fiscal_series ENABLE ROW LEVEL SECURITY;
CREATE POLICY escola_do_pedido ON fiscal_series
  USING (escola_id = (SELECT escola_do_pedido())) WITH CHECK (escola_id = (SELECT escola_do_pedido()));
CREATE POLICY plataforma ON fiscal_series TO pjschool_plataforma USING (true) WITH CHECK (true);
