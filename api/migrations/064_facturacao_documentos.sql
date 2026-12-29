-- =====================================================================
-- 064 · Facturação electrónica: os documentos e a factura-recibo de cada pagamento (entrega 5 do módulo)
--
-- Nas escolas com o módulo ligado e com séries, registar um pagamento cria a factura-recibo (FR) na mesma transacção
-- (aplicacao/facturacao/FacturacaoDosPagamentos.js): gravam-se os dois ou nenhum. Nas outras, nada muda.
--
-- 1. fiscal_documentos: o documento tal como foi emitido. O emissor e o cliente são cópias: se mudarem depois, a factura
--    antiga mantém o que tinha.
-- 2. fiscal_linhas: o que se facturou, com as contas da AGT já feitas.
-- 3. fiscal_clientes: o NIF com que um encarregado foi facturado. Depois da primeira factura com NIF, nem ele nem o nome mudam.
-- 4. fiscal_por_facturar: os pagamentos que ficaram sem factura, e porquê. São os que têm multa por atraso ou um mês pago
--    antes de começar: o responsável escolheu registá-los sem factura até o contabilista dizer como se facturam.
--
-- Os únicos são a segunda defesa contra números e facturas repetidos (a primeira são os bloqueios da emissão). Ficam para
-- as entregas seguintes: os gatilhos de imutabilidade e o resumo encadeado (6), a assinatura e a versão do programa (7), a
-- resposta da AGT (8) e o recibo (RG), que precisa da tabela das facturas que paga: até lá a base não o aceita.
-- =====================================================================

CREATE TABLE fiscal_documentos (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escola_id                uuid NOT NULL REFERENCES escolas (id),
  serie_id                 uuid NOT NULL,
  sequencia                integer NOT NULL CHECK (sequencia >= 1),
  numero                   text NOT NULL,                      -- o completo: «FR FR6327S1N/42»
  tipo                     text NOT NULL CHECK (tipo IN ('FR', 'FT', 'NC')),
  data                     date NOT NULL,                      -- a do servidor, em Luanda; a do pagamento vai na linha
  emitido_em               timestamptz NOT NULL,
  -- Copiados da série: um documento que não é de produção, ou é de formação, não tem valor fiscal
  estabelecimento_id       uuid NOT NULL,
  ambiente                 text NOT NULL CHECK (ambiente IN ('simulado', 'testes', 'producao')),
  contingencia             boolean NOT NULL,
  formacao                 boolean NOT NULL,
  emissor_nif              text NOT NULL,
  emissor_nome             text NOT NULL,
  emissor_morada           text NOT NULL,
  cliente_nome             text NOT NULL,
  cliente_morada           text,
  cliente_nif              text,                               -- NULL: consumidor final
  liquido                  numeric(14,2) NOT NULL CHECK (liquido > 0),
  imposto                  numeric(14,2) NOT NULL CHECK (imposto >= 0),
  total                    numeric(14,2) NOT NULL,
  estado                   text NOT NULL DEFAULT 'por_assinar'
                           CHECK (estado IN ('por_assinar', 'por_enviar', 'parado', 'enviado', 'valido', 'rejeitado', 'anulado')),
  pagamento_id             uuid,                               -- numa FR, o pagamento que a criou
  corrige_documento_id     uuid,                               -- o rejeitado pela AGT que este substitui
  referencia_documento_id  uuid,                               -- numa nota de crédito, a factura
  natureza                 text CHECK (natureza IN ('anulacao', 'rectificacao')),
  motivo                   text CHECK (length(motivo) BETWEEN 1 AND 60),
  emitido_por              uuid NOT NULL,
  UNIQUE (escola_id, id),
  UNIQUE (serie_id, sequencia),
  -- Um rejeitado só se substitui uma vez (se o novo também for rejeitado, é esse que se substitui)
  UNIQUE (corrige_documento_id),
  FOREIGN KEY (escola_id, serie_id)                REFERENCES fiscal_series (escola_id, id),
  FOREIGN KEY (escola_id, estabelecimento_id)      REFERENCES fiscal_estabelecimentos (escola_id, id),
  FOREIGN KEY (escola_id, pagamento_id)            REFERENCES pagamentos (escola_id, id),
  FOREIGN KEY (escola_id, corrige_documento_id)    REFERENCES fiscal_documentos (escola_id, id),
  FOREIGN KEY (escola_id, referencia_documento_id) REFERENCES fiscal_documentos (escola_id, id),
  FOREIGN KEY (escola_id, emitido_por)             REFERENCES utilizadores (escola_id, id),
  CONSTRAINT fiscal_documentos_numero CHECK (starts_with(numero, tipo || ' ') AND split_part(numero, '/', 2) = sequencia::text),
  CONSTRAINT fiscal_documentos_total CHECK (total = liquido + imposto),
  CONSTRAINT fiscal_documentos_fr_do_pagamento CHECK ((tipo = 'FR') = (pagamento_id IS NOT NULL)),
  CONSTRAINT fiscal_documentos_nota_de_credito CHECK (num_nonnulls(referencia_documento_id, natureza, motivo) = CASE tipo WHEN 'NC' THEN 3 ELSE 0 END)
);
-- Um pagamento tem no máximo uma factura-recibo que conte
CREATE UNIQUE INDEX fiscal_documentos_um_por_pagamento ON fiscal_documentos (pagamento_id) WHERE estado NOT IN ('rejeitado', 'anulado');
CREATE INDEX fiscal_documentos_pagamento ON fiscal_documentos (pagamento_id);
CREATE INDEX fiscal_documentos_referencia ON fiscal_documentos (referencia_documento_id);

CREATE TABLE fiscal_linhas (
  escola_id        uuid NOT NULL REFERENCES escolas (id),
  documento_id     uuid NOT NULL,
  ordem            smallint NOT NULL CHECK (ordem >= 1),
  codigo           text NOT NULL,
  descricao        text NOT NULL,
  tipo_operacao    text NOT NULL,
  quantidade       integer NOT NULL CHECK (quantidade >= 1),
  unidade          text NOT NULL,
  -- Sem IVA e com as casas todas: um preço de 100 Kz com IVA é 87,719298 Kz sem ele
  preco_base       numeric(18,6) NOT NULL CHECK (preco_base > 0),
  preco_unitario   numeric(22,10) NOT NULL,                    -- já com o desconto
  desconto         numeric(5,2) NOT NULL,
  taxa             numeric(5,2) NOT NULL,
  codigo_isencao   text,
  mencao           text,
  liquido          numeric(14,2) NOT NULL,
  imposto          numeric(14,2) NOT NULL,
  data_servico     date,                                       -- numa FR, o dia do pagamento
  cobranca_id      uuid,
  ordem_original   smallint,                                   -- numa nota de crédito, a linha da factura que devolve
  PRIMARY KEY (documento_id, ordem),
  FOREIGN KEY (escola_id, documento_id) REFERENCES fiscal_documentos (escola_id, id),
  FOREIGN KEY (escola_id, cobranca_id)  REFERENCES cobrancas (escola_id, id),
  -- Ou leva imposto, ou diz porque não leva
  CONSTRAINT fiscal_linhas_isencao CHECK (num_nonnulls(codigo_isencao, mencao) = CASE WHEN taxa = 0 THEN 2 ELSE 0 END)
);

CREATE TABLE fiscal_clientes (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escola_id       uuid NOT NULL REFERENCES escolas (id),
  encarregado_id  uuid NOT NULL,
  nif             text NOT NULL CHECK (nif ~ '^([0-9]{10}|[0-9]{9}[A-Z]{2}[0-9]{3})$'),
  nome            text NOT NULL,
  registado_por   uuid NOT NULL,
  registado_em    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (escola_id, id),
  UNIQUE (escola_id, encarregado_id),
  FOREIGN KEY (escola_id, encarregado_id) REFERENCES encarregados (escola_id, id),
  FOREIGN KEY (escola_id, registado_por)  REFERENCES utilizadores (escola_id, id)
);

-- Um pagamento está por facturar enquanto tiver aqui a sua linha, continuar válido e não tiver uma factura que conte
CREATE TABLE fiscal_por_facturar (
  pagamento_id        uuid PRIMARY KEY,
  escola_id           uuid NOT NULL REFERENCES escolas (id),
  motivos             text[] NOT NULL CHECK (cardinality(motivos) > 0 AND motivos <@ ARRAY['multa', 'adiantado']),
  -- O que a secretaria indicou para a factura, para não o perguntar outra vez
  estabelecimento_id  uuid,
  nif                 text CHECK (nif ~ '^([0-9]{10}|[0-9]{9}[A-Z]{2}[0-9]{3})$'),
  registado_em        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (escola_id, pagamento_id),
  FOREIGN KEY (escola_id, pagamento_id)       REFERENCES pagamentos (escola_id, id),
  FOREIGN KEY (escola_id, estabelecimento_id) REFERENCES fiscal_estabelecimentos (escola_id, id)
);

CREATE TRIGGER fiscal_por_facturar_so_insercao BEFORE UPDATE OR DELETE ON fiscal_por_facturar FOR EACH ROW EXECUTE FUNCTION impedir_alteracao();
CREATE TRIGGER fiscal_documentos_sem_delete BEFORE DELETE ON fiscal_documentos FOR EACH ROW EXECUTE FUNCTION impedir_alteracao();
CREATE TRIGGER fiscal_linhas_sem_delete     BEFORE DELETE ON fiscal_linhas     FOR EACH ROW EXECUTE FUNCTION impedir_alteracao();
CREATE TRIGGER fiscal_clientes_so_insercao  BEFORE UPDATE OR DELETE ON fiscal_clientes FOR EACH ROW EXECUTE FUNCTION impedir_alteracao();

ALTER TABLE fiscal_documentos ENABLE ROW LEVEL SECURITY;
CREATE POLICY escola_do_pedido ON fiscal_documentos
  USING (escola_id = (SELECT escola_do_pedido())) WITH CHECK (escola_id = (SELECT escola_do_pedido()));
CREATE POLICY plataforma ON fiscal_documentos TO pjschool_plataforma USING (true) WITH CHECK (true);
ALTER TABLE fiscal_linhas ENABLE ROW LEVEL SECURITY;
CREATE POLICY escola_do_pedido ON fiscal_linhas
  USING (escola_id = (SELECT escola_do_pedido())) WITH CHECK (escola_id = (SELECT escola_do_pedido()));
CREATE POLICY plataforma ON fiscal_linhas TO pjschool_plataforma USING (true) WITH CHECK (true);
ALTER TABLE fiscal_clientes ENABLE ROW LEVEL SECURITY;
CREATE POLICY escola_do_pedido ON fiscal_clientes
  USING (escola_id = (SELECT escola_do_pedido())) WITH CHECK (escola_id = (SELECT escola_do_pedido()));
CREATE POLICY plataforma ON fiscal_clientes TO pjschool_plataforma USING (true) WITH CHECK (true);
ALTER TABLE fiscal_por_facturar ENABLE ROW LEVEL SECURITY;
CREATE POLICY escola_do_pedido ON fiscal_por_facturar
  USING (escola_id = (SELECT escola_do_pedido())) WITH CHECK (escola_id = (SELECT escola_do_pedido()));
CREATE POLICY plataforma ON fiscal_por_facturar TO pjschool_plataforma USING (true) WITH CHECK (true);
