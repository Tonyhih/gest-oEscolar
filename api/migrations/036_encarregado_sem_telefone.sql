-- Encarregado sem telemóvel: a ficha pode ficar sem número e o acesso ao portal faz-se com um nome de
-- utilizador gerado pela escola: o n.º de processo do educando, um hífen e dois algarismos
-- (ex.: LDA-101-0008-01), com uma palavra-passe gerada que o encarregado troca no primeiro acesso.
ALTER TABLE encarregados ALTER COLUMN telefone DROP NOT NULL;

-- O nome de utilizador continua a ser PJ… para a equipa da escola; os encarregados têm o formato acima
ALTER TABLE utilizadores DROP CONSTRAINT IF EXISTS utilizadores_nome_utilizador_check;
ALTER TABLE utilizadores ADD CONSTRAINT utilizadores_nome_utilizador_check CHECK (
  nome_utilizador ~ '^PJ[A-Z0-9]{6}$'
  OR (perfil = 'encarregado' AND length(nome_utilizador) <= 48 AND nome_utilizador ~ '^[A-Z0-9][A-Z0-9-]*-[0-9]{2}$'));
