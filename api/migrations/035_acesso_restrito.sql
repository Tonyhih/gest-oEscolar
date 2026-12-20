-- Página «Acesso restrito» do administrador da plataforma: a redefinição da palavra-passe dos directores só
-- abre depois de o administrador confirmar outra vez a sua palavra-passe (a mesma com que entra na app).
-- Confirmada, a sessão (o jti do token) fica com o acesso aberto durante uns minutos. Mudar a palavra-passe
-- termina as sessões e, com elas, os acessos abertos.
CREATE TABLE acessos_restritos (
  jti           uuid PRIMARY KEY,
  utilizador_id uuid NOT NULL REFERENCES utilizadores (id) ON DELETE CASCADE,
  aberto_em     timestamptz NOT NULL DEFAULT now(),
  ate           timestamptz NOT NULL
);
-- Não pertence a uma escola: só o papel da plataforma a vê
ALTER TABLE acessos_restritos ENABLE ROW LEVEL SECURITY;
CREATE POLICY plataforma ON acessos_restritos TO pjschool_plataforma USING (true) WITH CHECK (true);
