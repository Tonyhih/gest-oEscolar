-- O director autoriza (ou não) a secretaria a criar, ao criar uma turma, a classe, o curso e o plano curricular
-- do catálogo que a escola ainda não tem. Desligado por omissão: é o director que decide ligar.
ALTER TABLE escolas
  ADD COLUMN secretaria_cria_planos boolean NOT NULL DEFAULT false;
