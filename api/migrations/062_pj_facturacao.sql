-- =====================================================================
-- 062 · Ligação à PJ Facturação (RF122)
--
-- A PJ Facturação é outro programa, com a sua base: é ela que emite as facturas. Aqui fica só o que o PJschool lhe
-- pediu e o que ela respondeu.
-- 1. facturacao_escolas: o interruptor de cada escola, que só a administração da plataforma liga, e a ligação que o
--    director faz com um código. Sem linha, ou com activa = false, os pagamentos registam-se como sempre.
-- 2. facturacao_pedidos: cada pagamento grava o seu pedido na mesma transacção. O pedido repete-se até haver
--    resposta, sempre com o mesmo código, por isso nunca dá duas facturas.
-- 3. facturacao_documentos: os números e os estados, para mostrar no recibo e no portal sem perguntar de cada vez.
-- =====================================================================

CREATE TABLE facturacao_escolas (
  escola_id             uuid PRIMARY KEY REFERENCES escolas (id),
  activa                boolean NOT NULL DEFAULT false,
  -- cortada: desligada do lado da PJ Facturação; os pedidos continuam a guardar-se. desligada: pelo director
  estado                text NOT NULL DEFAULT 'por_ligar' CHECK (estado IN ('por_ligar', 'ligada', 'cortada', 'desligada')),
  ligacao_id            uuid UNIQUE,
  empresa_nome          text,
  estabelecimento_id    uuid,
  estabelecimento_nome  text,
  ligada_em             timestamptz,
  ligada_por            uuid REFERENCES utilizadores (id) ON DELETE SET NULL,
  desligada_em          timestamptz,
  -- Até que novidade já se leu, e quando se perguntou
  lida_ate              bigint NOT NULL DEFAULT 0,
  lida_em               timestamptz,
  rubricas_resumo       text,           -- SHA-256 das rubricas que já lá estão
  situacao              jsonb,          -- a última resposta sobre a empresa: { podeFacturar, emFalta, rubricasSemIva, ensaio }
  falha                 text,           -- porque não se conseguiu falar com ela; vazio: a última vez correu bem
  conferencia           jsonb,          -- { dia, documentos, emFalta: [números] }
  CHECK (estado = 'por_ligar' OR ligacao_id IS NOT NULL)
);
ALTER TABLE facturacao_escolas ENABLE ROW LEVEL SECURITY;
CREATE POLICY escola_do_pedido ON facturacao_escolas
  USING (escola_id = (SELECT escola_do_pedido())) WITH CHECK (escola_id = (SELECT escola_do_pedido()));
CREATE POLICY plataforma ON facturacao_escolas TO pjschool_plataforma USING (true) WITH CHECK (true);

CREATE TABLE facturacao_pedidos (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escola_id         uuid NOT NULL REFERENCES escolas (id),
  pagamento_id      uuid NOT NULL,
  tipo              text NOT NULL CHECK (tipo IN ('factura', 'anulacao')),
  conteudo          jsonb NOT NULL,     -- o que se pede, tal como o pagamento ficou registado
  -- retirado: o pagamento anulou-se antes de o pedido ter resposta
  estado            text NOT NULL DEFAULT 'por_enviar' CHECK (estado IN ('por_enviar', 'feito', 'retirado')),
  tentativas        integer NOT NULL DEFAULT 0 CHECK (tentativas >= 0),
  ultima_tentativa  timestamptz,
  proxima_em        timestamptz NOT NULL DEFAULT now(),
  falha             text,
  falha_codigo      text,
  criado_em         timestamptz NOT NULL DEFAULT now(),
  terminado_em      timestamptz,
  UNIQUE (escola_id, pagamento_id, tipo),
  FOREIGN KEY (escola_id, pagamento_id) REFERENCES pagamentos (escola_id, id),
  CHECK ((estado = 'por_enviar') = (terminado_em IS NULL))
);
CREATE INDEX facturacao_pedidos_por_enviar ON facturacao_pedidos (escola_id, proxima_em) WHERE estado = 'por_enviar';
ALTER TABLE facturacao_pedidos ENABLE ROW LEVEL SECURITY;
CREATE POLICY escola_do_pedido ON facturacao_pedidos
  USING (escola_id = (SELECT escola_do_pedido())) WITH CHECK (escola_id = (SELECT escola_do_pedido()));
CREATE POLICY plataforma ON facturacao_pedidos TO pjschool_plataforma USING (true) WITH CHECK (true);

CREATE TABLE facturacao_documentos (
  id               uuid PRIMARY KEY,    -- o da PJ Facturação
  escola_id        uuid NOT NULL REFERENCES escolas (id),
  pagamento_id     uuid NOT NULL,
  numero           text NOT NULL,
  tipo             text NOT NULL,       -- FR, FA ou NC
  data             date NOT NULL,
  total            numeric(14, 2) NOT NULL,
  estado           text NOT NULL CHECK (estado IN ('por_enviar', 'enviado', 'parado', 'aceite', 'recusado', 'anulado')),
  mes              text,                -- 2027-01, numa factura de um mês pago adiantado
  factura_id       uuid,                -- a que uma nota de crédito corrige
  substituido_por  uuid,                -- o que se emitiu no lugar de um recusado
  actualizado_em   timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (escola_id, pagamento_id) REFERENCES pagamentos (escola_id, id)
);
CREATE INDEX facturacao_documentos_pagamento ON facturacao_documentos (escola_id, pagamento_id);
CREATE INDEX facturacao_documentos_dia ON facturacao_documentos (escola_id, data);
ALTER TABLE facturacao_documentos ENABLE ROW LEVEL SECURITY;
CREATE POLICY escola_do_pedido ON facturacao_documentos
  USING (escola_id = (SELECT escola_do_pedido())) WITH CHECK (escola_id = (SELECT escola_do_pedido()));
CREATE POLICY plataforma ON facturacao_documentos TO pjschool_plataforma USING (true) WITH CHECK (true);
