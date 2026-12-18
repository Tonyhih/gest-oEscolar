-- Revisão de segurança, etapa 01: «Sair» termina a sessão também no servidor.
-- Cada token leva um identificador (jti). Ao sair, o jti fica aqui até o token expirar; um token
-- que esteja nesta tabela é recusado, mesmo que alguém o tenha copiado do telemóvel.
-- «Sair» sem rede: o telemóvel guarda só o jti (não serve para entrar) e envia-o quando a ligação
-- volta; aí não se sabe de quem é a sessão (utilizador_id fica vazio).
CREATE TABLE sessoes_terminadas (
  jti           uuid PRIMARY KEY,
  utilizador_id uuid REFERENCES utilizadores(id) ON DELETE CASCADE,
  expira        timestamptz NOT NULL
);
CREATE INDEX sessoes_terminadas_expira ON sessoes_terminadas (expira);
