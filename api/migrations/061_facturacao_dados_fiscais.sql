-- =====================================================================
-- 061 · Facturação electrónica: os dados fiscais da escola (entrega 1 do módulo)
--
-- 1. O interruptor do módulo, por escola, desligado por omissão: liga-o o administrador da plataforma. Desligado,
--    o PJschool funciona como antes e a escola não vê nada da facturação.
-- 2. fiscal_escolas: quem factura (NIF, nome e morada fiscais, regime de IVA, código de actividade), uma linha por
--    escola. Não é a morada de contacto de «escolas»: a fiscal é a que a escola tem na AGT.
-- 3. fiscal_estabelecimentos: os edifícios da escola, com o código que têm na AGT.
--
-- Ainda não se emite nada: as séries, os documentos e as chaves vêm nas migrações seguintes.
-- =====================================================================

ALTER TABLE escolas ADD COLUMN facturacao_electronica boolean NOT NULL DEFAULT false;

CREATE TABLE fiscal_escolas (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escola_id          uuid NOT NULL REFERENCES escolas (id),
  -- 10 algarismos ou, num titular em nome individual, o número do B.I. (9 algarismos, 2 letras e 3 algarismos).
  -- Não é único entre escolas: a mesma empresa pode ter mais de uma escola no PJschool.
  nif                text NOT NULL CHECK (nif ~ '^([0-9]{10}|[0-9]{9}[A-Z]{2}[0-9]{3})$'),
  nome_fiscal        text NOT NULL CHECK (length(nome_fiscal) BETWEEN 3 AND 200),
  morada_fiscal      text NOT NULL CHECK (length(morada_fiscal) BETWEEN 5 AND 300),
  regime_iva         text NOT NULL CHECK (regime_iva IN ('geral', 'simplificado', 'exclusao')),
  codigo_actividade  text CHECK (codigo_actividade ~ '^[0-9]{4,5}$'),
  -- O dia em que a escola aderiu à facturação electrónica na AGT; NULL: ainda não aderiu
  adesao_agt_em      date,
  modo               text NOT NULL DEFAULT 'factura_recibo' CHECK (modo IN ('factura_recibo', 'factura_e_recibo')),
  -- Para onde vão os documentos. A escola não o muda; «producao» só depois do certificado da AGT
  ambiente           text NOT NULL DEFAULT 'simulado' CHECK (ambiente IN ('simulado', 'testes', 'producao')),
  actualizado_por    uuid,
  actualizado_em     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (escola_id),
  UNIQUE (escola_id, id),
  FOREIGN KEY (escola_id, actualizado_por) REFERENCES utilizadores (escola_id, id)
);
ALTER TABLE fiscal_escolas ENABLE ROW LEVEL SECURITY;
CREATE POLICY escola_do_pedido ON fiscal_escolas
  USING (escola_id = (SELECT escola_do_pedido())) WITH CHECK (escola_id = (SELECT escola_do_pedido()));
CREATE POLICY plataforma ON fiscal_escolas TO pjschool_plataforma USING (true) WITH CHECK (true);

-- Um estabelecimento não se apaga (as séries e as facturas vão apontar para ele): deixa de estar activo.
CREATE TABLE fiscal_estabelecimentos (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  escola_id        uuid NOT NULL REFERENCES escolas (id),
  -- O código dado pela AGT; NULL enquanto a escola não registar o estabelecimento no portal
  codigo_agt       text CHECK (codigo_agt ~ '^[A-Za-z0-9._/-]{1,20}$'),
  nome             text NOT NULL CHECK (length(nome) BETWEEN 2 AND 120),
  morada           text NOT NULL CHECK (length(morada) BETWEEN 5 AND 300),
  activo           boolean NOT NULL DEFAULT true,
  criado_em        timestamptz NOT NULL DEFAULT now(),
  actualizado_por  uuid,
  actualizado_em   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (escola_id, id),
  UNIQUE (escola_id, codigo_agt),
  FOREIGN KEY (escola_id, actualizado_por) REFERENCES utilizadores (escola_id, id)
);
CREATE UNIQUE INDEX fiscal_estabelecimentos_nome ON fiscal_estabelecimentos (escola_id, lower(nome));
ALTER TABLE fiscal_estabelecimentos ENABLE ROW LEVEL SECURITY;
CREATE POLICY escola_do_pedido ON fiscal_estabelecimentos
  USING (escola_id = (SELECT escola_do_pedido())) WITH CHECK (escola_id = (SELECT escola_do_pedido()));
CREATE POLICY plataforma ON fiscal_estabelecimentos TO pjschool_plataforma USING (true) WITH CHECK (true);
