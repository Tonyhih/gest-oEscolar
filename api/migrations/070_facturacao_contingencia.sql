-- =====================================================================
-- 070 · Facturação electrónica: falhas, ano novo, papel, cópias repostas e conferência diária (entrega 12 do módulo)
--
-- 1. fiscal_pedidos_series: o que se pede à AGT. O director pede as primeiras; daí em diante o enviador pede as que
--    faltam: as do ano seguinte, a partir de 16 de Dezembro, e outra quando uma está a chegar ao fim. Por isso uma série
--    em utilização pode ter já a seguinte à espera, e o índice único da 063 passa a dois.
-- 2. fiscal_comunicacao e fiscal_contingencias: quando é que a AGT respondeu pela última vez a cada escola, e desde quando
--    até quando se emitiu em contingência por ela não responder.
-- 3. O papel: uma factura passada num bloco durante uma avaria entra depois numa série só para isso (recuperacao), com a
--    série e o número do papel. Também assim entra a que se perdeu ao repor uma cópia da base e só existe no duplicado.
-- 4. fiscal_reposicoes: cada vez que se repõe uma cópia da base. A emissão fica fechada até a AGT dizer qual foi o último
--    número de cada série; fecham-se todas, pedem-se outras, e guarda-se o que a AGT tem e a cópia não trouxe.
-- 5. fiscal_conferencias e fiscal_diferencas: a comparação de todos os dias entre o que a AGT tem e o que nós temos.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Séries
-- ---------------------------------------------------------------------
-- Só para facturas que já existiam em papel ou num duplicado
ALTER TABLE fiscal_series ADD COLUMN recuperacao boolean NOT NULL DEFAULT false;
ALTER TABLE fiscal_series DROP CONSTRAINT fiscal_series_uma_marca;
ALTER TABLE fiscal_series ADD CONSTRAINT fiscal_series_uma_marca CHECK (contingencia::int + formacao::int + recuperacao::int <= 1);

-- No máximo uma em utilização e uma por estrear, para cada uso: emite-se sempre pela que está em utilização
DROP INDEX fiscal_series_uma_aberta;
CREATE UNIQUE INDEX fiscal_series_uma_por_estrear
  ON fiscal_series (escola_id, ambiente, nif, estabelecimento_id, tipo, ano, contingencia, formacao, recuperacao) WHERE estado = 'A';
CREATE UNIQUE INDEX fiscal_series_uma_em_uso
  ON fiscal_series (escola_id, ambiente, nif, estabelecimento_id, tipo, ano, contingencia, formacao, recuperacao) WHERE estado = 'U';

CREATE TABLE fiscal_pedidos_series (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escola_id           uuid NOT NULL REFERENCES escolas (id),
  nif                 text NOT NULL CHECK (nif ~ '^([0-9]{10}|[0-9]{9}[A-Z]{2}[0-9]{3})$'),
  ambiente            text NOT NULL CHECK (ambiente IN ('simulado', 'testes', 'producao')),
  estabelecimento_id  uuid NOT NULL,
  tipo                text NOT NULL CHECK (tipo IN ('FR', 'NC')),
  ano                 integer NOT NULL CHECK (ano BETWEEN 2025 AND 2999),
  contingencia        boolean NOT NULL,
  recuperacao         boolean NOT NULL,
  pedido_por          uuid,                                    -- NULL: o enviador, sozinho
  pedido_em           timestamptz NOT NULL DEFAULT clock_timestamp(),
  submissao           uuid NOT NULL DEFAULT gen_random_uuid(), -- submissionUUID: igual enquanto não houver resposta
  tentativas          integer NOT NULL DEFAULT 0,
  proxima_em          timestamptz DEFAULT clock_timestamp(),
  ultima_falha        text,
  erros               jsonb CHECK (jsonb_typeof(erros) = 'array'),  -- a última recusa da AGT
  serie_id            uuid,                                    -- a que a AGT deu
  terminado_em        timestamptz,                             -- sem série: deixou de ser precisa
  UNIQUE (escola_id, id),
  FOREIGN KEY (escola_id, estabelecimento_id) REFERENCES fiscal_estabelecimentos (escola_id, id),
  FOREIGN KEY (escola_id, pedido_por)         REFERENCES utilizadores (escola_id, id),
  FOREIGN KEY (escola_id, serie_id)           REFERENCES fiscal_series (escola_id, id),
  CONSTRAINT fiscal_pedidos_series_terminado CHECK ((proxima_em IS NULL) = (terminado_em IS NOT NULL) AND (serie_id IS NULL OR terminado_em IS NOT NULL)),
  CONSTRAINT fiscal_pedidos_series_uma_marca CHECK (NOT (contingencia AND recuperacao))
);
CREATE UNIQUE INDEX fiscal_pedidos_series_um_de_cada
  ON fiscal_pedidos_series (escola_id, ambiente, nif, estabelecimento_id, tipo, ano, contingencia, recuperacao) WHERE terminado_em IS NULL;

-- ---------------------------------------------------------------------
-- Falhas de comunicação
-- ---------------------------------------------------------------------
CREATE TABLE fiscal_comunicacao (
  escola_id           uuid NOT NULL REFERENCES escolas (id),
  nif                 text NOT NULL,
  ambiente            text NOT NULL CHECK (ambiente IN ('simulado', 'testes', 'producao')),
  ultima_resposta_em  timestamptz NOT NULL,                    -- a qualquer pedido
  ultima_entrega_em   timestamptz,                             -- a uma entrega de facturas, mesmo que a tenha recusado
  PRIMARY KEY (escola_id, nif, ambiente)
);

CREATE TABLE fiscal_contingencias (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escola_id    uuid NOT NULL REFERENCES escolas (id),
  nif          text NOT NULL,
  ambiente     text NOT NULL CHECK (ambiente IN ('simulado', 'testes', 'producao')),
  inicio       timestamptz NOT NULL DEFAULT clock_timestamp(),
  fim          timestamptz CHECK (fim >= inicio),
  -- A lei manda a escola informar a AGT de que está em contingência
  avisada_em   timestamptz,
  avisada_por  uuid,
  UNIQUE (escola_id, id),
  FOREIGN KEY (escola_id, avisada_por) REFERENCES utilizadores (escola_id, id),
  CONSTRAINT fiscal_contingencias_avisada CHECK ((avisada_em IS NULL) = (avisada_por IS NULL))
);
CREATE UNIQUE INDEX fiscal_contingencias_uma_aberta ON fiscal_contingencias (escola_id, nif, ambiente) WHERE fim IS NULL;

CREATE FUNCTION guardar_contingencia_fiscal() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (to_jsonb(NEW) - ARRAY['fim', 'avisada_em', 'avisada_por']) IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['fim', 'avisada_em', 'avisada_por'])
     OR (OLD.fim IS NOT NULL AND NEW.fim IS DISTINCT FROM OLD.fim)
     OR (OLD.avisada_em IS NOT NULL AND (NEW.avisada_em, NEW.avisada_por) IS DISTINCT FROM (OLD.avisada_em, OLD.avisada_por)) THEN
    RAISE EXCEPTION 'O registo de uma contingência não se altera: só termina.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER fiscal_contingencias_guardar      BEFORE UPDATE   ON fiscal_contingencias FOR EACH ROW       EXECUTE FUNCTION guardar_contingencia_fiscal();
CREATE TRIGGER fiscal_contingencias_sem_delete   BEFORE DELETE   ON fiscal_contingencias FOR EACH ROW       EXECUTE FUNCTION impedir_alteracao();
CREATE TRIGGER fiscal_contingencias_sem_truncate BEFORE TRUNCATE ON fiscal_contingencias FOR EACH STATEMENT EXECUTE FUNCTION impedir_truncagem();

-- ---------------------------------------------------------------------
-- Facturas que já existiam: em papel (M) ou no duplicado do cliente (D)
-- ---------------------------------------------------------------------
ALTER TABLE fiscal_documentos
  ADD COLUMN origem         text CHECK (origem IN ('M', 'D')),
  ADD COLUMN origem_serie   text CHECK (length(origem_serie) BETWEEN 1 AND 60),
  ADD COLUMN origem_numero  text CHECK (length(origem_numero) BETWEEN 1 AND 20),
  ADD COLUMN origem_data    date,
  ADD CONSTRAINT fiscal_documentos_origem CHECK (num_nonnulls(origem, origem_serie, origem_numero, origem_data) IN (0, 4) AND (origem IS NULL OR tipo IN ('FR', 'FT')));
-- Cada papel só entra uma vez. O documento que vem no lugar de um rejeitado leva o mesmo papel
CREATE UNIQUE INDEX fiscal_documentos_origem_unica ON fiscal_documentos (escola_id, origem, lower(origem_serie), origem_numero)
  WHERE origem IS NOT NULL AND corrige_documento_id IS NULL;

ALTER TABLE fiscal_por_facturar DROP CONSTRAINT fiscal_por_facturar_motivos_check;
ALTER TABLE fiscal_por_facturar ADD CONSTRAINT fiscal_por_facturar_motivos_check
  CHECK (cardinality(motivos) > 0 AND motivos <@ ARRAY['multa', 'adiantado', 'emissao_parada', 'sem_comunicacao', 'reposicao']);
ALTER TABLE fiscal_por_facturar
  ADD COLUMN origem         text CHECK (origem IN ('M', 'D')),
  ADD COLUMN origem_serie   text,
  ADD COLUMN origem_numero  text,
  ADD COLUMN origem_data    date,
  ADD CONSTRAINT fiscal_por_facturar_origem CHECK (num_nonnulls(origem, origem_serie, origem_numero, origem_data) IN (0, 4));
CREATE UNIQUE INDEX fiscal_por_facturar_origem_unica ON fiscal_por_facturar (escola_id, origem, lower(origem_serie), origem_numero) WHERE origem IS NOT NULL;

-- ---------------------------------------------------------------------
-- Repor uma cópia da base
-- ---------------------------------------------------------------------
CREATE TABLE fiscal_reposicoes (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escola_id      uuid NOT NULL REFERENCES escolas (id),
  ordem          integer NOT NULL CHECK (ordem >= 1),          -- quantas vezes já se repôs uma cópia
  copia_de       timestamptz NOT NULL,                         -- o momento da cópia: o que veio depois perdeu-se
  -- registada: por quem repôs a cópia; descoberta: a AGT tem números que nós não temos
  causa          text NOT NULL CHECK (causa IN ('registada', 'descoberta')),
  registada_em   timestamptz NOT NULL DEFAULT clock_timestamp(),
  proxima_em     timestamptz DEFAULT clock_timestamp(),        -- quando se pergunta (outra vez) à AGT
  tentativas     integer NOT NULL DEFAULT 0,
  ultima_falha   text,
  series         jsonb,                                        -- [{ codigo, nosso, agt }]: o último número de cada série, aqui e lá
  confirmada_em  timestamptz,                                  -- a AGT disse os últimos números, e as séries fecharam-se
  terminada_em   timestamptz,                                  -- já há séries novas: volta-se a emitir
  UNIQUE (escola_id, id),
  UNIQUE (escola_id, ordem),
  CONSTRAINT fiscal_reposicoes_passos CHECK ((confirmada_em IS NULL) = (series IS NULL) AND (confirmada_em IS NULL) = (proxima_em IS NOT NULL)
    AND (terminada_em IS NULL OR confirmada_em IS NOT NULL))
);
CREATE UNIQUE INDEX fiscal_reposicoes_uma_aberta ON fiscal_reposicoes (escola_id) WHERE terminada_em IS NULL;
CREATE TRIGGER fiscal_reposicoes_sem_delete   BEFORE DELETE   ON fiscal_reposicoes FOR EACH ROW       EXECUTE FUNCTION impedir_alteracao();
CREATE TRIGGER fiscal_reposicoes_sem_truncate BEFORE TRUNCATE ON fiscal_reposicoes FOR EACH STATEMENT EXECUTE FUNCTION impedir_truncagem();

-- O que a AGT tem e a cópia não trouxe. O pagamento liga-se quando a secretaria o registar outra vez, com o duplicado na mão
CREATE TABLE fiscal_recuperados (
  escola_id     uuid NOT NULL REFERENCES escolas (id),
  reposicao_id  uuid NOT NULL,
  nif           text NOT NULL,
  ambiente      text NOT NULL,
  numero        text NOT NULL,                                 -- o completo: «FR FRA1/43»
  tipo          text NOT NULL,
  data          date NOT NULL,
  total         numeric(14,2) NOT NULL,
  pagamento_id  uuid UNIQUE,
  PRIMARY KEY (escola_id, nif, ambiente, numero),
  FOREIGN KEY (escola_id, reposicao_id) REFERENCES fiscal_reposicoes (escola_id, id),
  FOREIGN KEY (escola_id, pagamento_id) REFERENCES pagamentos (escola_id, id)
);
CREATE TRIGGER fiscal_recuperados_sem_delete BEFORE DELETE ON fiscal_recuperados FOR EACH ROW EXECUTE FUNCTION impedir_alteracao();

-- ---------------------------------------------------------------------
-- A conferência de todos os dias
-- ---------------------------------------------------------------------
CREATE TABLE fiscal_conferencias (
  escola_id   uuid NOT NULL REFERENCES escolas (id),
  nif         text NOT NULL,
  ambiente    text NOT NULL CHECK (ambiente IN ('simulado', 'testes', 'producao')),
  dia         date NOT NULL,                                   -- as facturas deste dia
  volta       integer NOT NULL CHECK (volta >= 1),             -- quantos dias depois: o comprador tem dois meses para recusar
  feita_em    timestamptz NOT NULL DEFAULT clock_timestamp(),
  na_agt      integer NOT NULL,
  aqui        integer NOT NULL,
  diferencas  integer NOT NULL,
  PRIMARY KEY (escola_id, nif, ambiente, dia, volta)
);

CREATE TABLE fiscal_diferencas (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escola_id      uuid NOT NULL REFERENCES escolas (id),
  nif            text NOT NULL,
  ambiente       text NOT NULL CHECK (ambiente IN ('simulado', 'testes', 'producao')),
  -- falta_na_agt: nós temo-la por válida e ela não a tem; so_na_agt: ao contrário; valor: não é o mesmo; comprador: ele recusou-a
  tipo           text NOT NULL CHECK (tipo IN ('falta_na_agt', 'so_na_agt', 'valor', 'comprador')),
  numero         text NOT NULL,
  documento_id   uuid,
  dia            date NOT NULL,
  total_agt      numeric(14,2),
  encontrada_em  timestamptz NOT NULL DEFAULT clock_timestamp(),
  resolvida_em   timestamptz,                                  -- numa conferência seguinte já não estava
  vista_em       timestamptz,                                  -- o director já sabe
  vista_por      uuid,
  UNIQUE (escola_id, id),
  FOREIGN KEY (escola_id, documento_id) REFERENCES fiscal_documentos (escola_id, id),
  FOREIGN KEY (escola_id, vista_por)    REFERENCES utilizadores (escola_id, id),
  CONSTRAINT fiscal_diferencas_vista CHECK ((vista_em IS NULL) = (vista_por IS NULL))
);
CREATE UNIQUE INDEX fiscal_diferencas_uma_por_numero ON fiscal_diferencas (escola_id, nif, ambiente, tipo, numero) WHERE resolvida_em IS NULL;
CREATE INDEX fiscal_documentos_do_dia ON fiscal_documentos (escola_id, data);

-- ---------------------------------------------------------------------
-- Cada escola só vê o que é dela
-- ---------------------------------------------------------------------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['fiscal_pedidos_series', 'fiscal_comunicacao', 'fiscal_contingencias', 'fiscal_reposicoes', 'fiscal_recuperados',
                           'fiscal_conferencias', 'fiscal_diferencas'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY escola_do_pedido ON %I USING (escola_id = (SELECT escola_do_pedido())) WITH CHECK (escola_id = (SELECT escola_do_pedido()))', t);
    EXECUTE format('CREATE POLICY plataforma ON %I TO pjschool_plataforma USING (true) WITH CHECK (true)', t);
  END LOOP;
END $$;
