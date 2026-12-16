-- Correcções do teste de segurança.

-- 1) Versão da sessão: vai no token e é comparada em cada pedido. Muda sempre que a palavra-passe
--    muda (troca, reposição pelo director, activação ou recuperação), por isso as sessões abertas
--    antes deixam de valer em todos os aparelhos. Os tokens antigos, sem versão, contam como 0.
ALTER TABLE utilizadores ADD COLUMN sessao_versao integer NOT NULL DEFAULT 0;

CREATE FUNCTION utilizadores_nova_sessao() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.palavra_passe_hash IS DISTINCT FROM OLD.palavra_passe_hash THEN
    NEW.sessao_versao := OLD.sessao_versao + 1;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER utilizadores_nova_sessao BEFORE UPDATE OF palavra_passe_hash ON utilizadores
  FOR EACH ROW EXECUTE FUNCTION utilizadores_nova_sessao();

-- 2) Tentativas falhadas por identificador (email, telemóvel ou n.º de processo), além do limite por IP.
--    A chave é um hash do identificador; existe também para identificadores sem conta, para que o
--    bloqueio não revele se a conta existe.
CREATE TABLE tentativas_entrada (
  chave         text PRIMARY KEY,
  falhas        integer NOT NULL DEFAULT 0,
  ultima_falha  timestamptz NOT NULL DEFAULT now(),
  bloqueado_ate timestamptz
);
CREATE INDEX tentativas_entrada_ultima ON tentativas_entrada (ultima_falha);
