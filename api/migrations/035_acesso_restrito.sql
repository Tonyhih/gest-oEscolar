-- Página «Acesso restrito» do administrador da plataforma: a redefinição da palavra-passe dos directores só
-- abre com o código de acesso da plataforma (guardado só como hash; criado e mudado com a palavra-passe do
-- administrador). Ao escrever o código certo, a sessão do administrador fica com o acesso aberto durante uns
-- minutos; mudar o código fecha todos os acessos abertos (a versão do código muda).
ALTER TABLE plataforma_definicoes
  ADD COLUMN codigo_acesso_hash text,
  ADD COLUMN codigo_acesso_versao int NOT NULL DEFAULT 0,
  ADD COLUMN codigo_acesso_em timestamptz;

CREATE TABLE acessos_restritos (
  jti           uuid PRIMARY KEY,
  utilizador_id uuid NOT NULL REFERENCES utilizadores (id) ON DELETE CASCADE,
  versao_codigo int NOT NULL,
  aberto_em     timestamptz NOT NULL DEFAULT now(),
  ate           timestamptz NOT NULL
);
-- Não pertence a uma escola: só o papel da plataforma a vê
ALTER TABLE acessos_restritos ENABLE ROW LEVEL SECURITY;
CREATE POLICY plataforma ON acessos_restritos TO pjschool_plataforma USING (true) WITH CHECK (true);
