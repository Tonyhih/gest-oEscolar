-- Confirmação do email e recuperação da palavra-passe por email.
--
-- Quem tem email na conta recebe uma ligação para o confirmar. Só um email confirmado serve para recuperar a
-- palavra-passe («Esqueci a palavra-passe»). A conta funciona da mesma maneira enquanto não o confirmar.
ALTER TABLE utilizadores ADD COLUMN email_confirmado_em timestamptz;

-- Mudar o email anula a confirmação: o email novo tem de ser confirmado outra vez
CREATE FUNCTION email_por_confirmar() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF lower(coalesce(NEW.email, '')) IS DISTINCT FROM lower(coalesce(OLD.email, '')) THEN
    NEW.email_confirmado_em := NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER utilizadores_email_por_confirmar BEFORE UPDATE OF email ON utilizadores
  FOR EACH ROW EXECUTE FUNCTION email_por_confirmar();

-- As ligações enviadas por email: guarda-se só o resumo (SHA-256) do código da ligação, nunca o código.
-- Cada ligação serve uma vez e caduca; a de confirmação é do email para que foi enviada.
CREATE TABLE ligacoes_email (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  utilizador_id uuid NOT NULL REFERENCES utilizadores (id) ON DELETE CASCADE,
  tipo          text NOT NULL CHECK (tipo IN ('confirmar', 'recuperar')),
  email         text NOT NULL,
  resumo        text NOT NULL UNIQUE,
  criada_em     timestamptz NOT NULL DEFAULT now(),
  expira_em     timestamptz NOT NULL,
  usada_em      timestamptz
);
CREATE INDEX ligacoes_email_utilizador ON ligacoes_email (utilizador_id, tipo, criada_em DESC);

-- Não tem escola_id: a escola é a do utilizador (como os pedidos idempotentes). As páginas públicas
-- (confirmar, esqueci, repor) usam o papel da plataforma.
ALTER TABLE ligacoes_email ENABLE ROW LEVEL SECURITY;
CREATE POLICY escola_do_pedido ON ligacoes_email
  USING (EXISTS (SELECT 1 FROM utilizadores u WHERE u.id = ligacoes_email.utilizador_id))
  WITH CHECK (EXISTS (SELECT 1 FROM utilizadores u WHERE u.id = ligacoes_email.utilizador_id));
CREATE POLICY plataforma ON ligacoes_email TO pjschool_plataforma USING (true) WITH CHECK (true);
