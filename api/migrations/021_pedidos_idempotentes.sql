-- Modo sem internet: o telemóvel guarda os registos feitos sem rede e envia-os quando a ligação volta.
-- Cada envio leva uma chave única (cabeçalho Idempotency-Key). Se o mesmo envio chegar duas vezes
-- (a rede caiu depois de o servidor gravar, por exemplo), a segunda vez devolve a resposta guardada
-- em vez de registar outra vez: um pagamento nunca fica em duplicado.
CREATE TABLE pedidos_idempotentes (
  utilizador_id uuid NOT NULL REFERENCES utilizadores(id) ON DELETE CASCADE,
  chave         text NOT NULL,
  metodo        text NOT NULL,
  caminho       text NOT NULL,
  estado        integer,          -- null enquanto o pedido está a ser processado
  corpo         jsonb,
  criado_em     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (utilizador_id, chave)
);
CREATE INDEX pedidos_idempotentes_criado ON pedidos_idempotentes (criado_em);
