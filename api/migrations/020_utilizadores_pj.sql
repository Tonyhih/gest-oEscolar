-- Utilizadores gerados pelo sistema para a equipa da escola.
-- 1) Nome de utilizador «PJ» + 6 letras e números aleatórios (ex.: PJ7K2M9Q). Entra-se com ele ou com o email.
--    É criado automaticamente para todas as contas da escola (direcção, secretaria, coordenação, professores);
--    os encarregados entram pelo telemóvel e os alunos pelo n.º de processo.
ALTER TABLE utilizadores ADD COLUMN nome_utilizador text CHECK (nome_utilizador ~ '^PJ[A-Z0-9]{6}$');
CREATE UNIQUE INDEX utilizadores_nome_unico ON utilizadores (nome_utilizador);

-- 2) Palavra-passe gerida pelo director: gerada pelo sistema, fixa (o utilizador não a troca) e guardada
--    cifrada (AES-256-GCM, chave derivada do segredo da API) para a lista em PDF do director.
--    O login continua a verificar só o hash bcrypt.
ALTER TABLE utilizadores ADD COLUMN senha_gerida boolean NOT NULL DEFAULT false;
ALTER TABLE utilizadores ADD COLUMN senha_cifrada text;

-- Sem email: a conta da escola tem o nome de utilizador
ALTER TABLE utilizadores DROP CONSTRAINT utilizador_com_identificador;
ALTER TABLE utilizadores ADD CONSTRAINT utilizador_com_identificador
  CHECK (email IS NOT NULL OR telefone IS NOT NULL OR nome_utilizador IS NOT NULL OR perfil = 'aluno');

CREATE FUNCTION gerar_nome_utilizador() RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  alfabeto constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- sem I, O, 0 e 1 (confundem-se)
  candidato text;
BEGIN
  LOOP
    candidato := 'PJ';
    FOR i IN 1..6 LOOP
      candidato := candidato || substr(alfabeto, 1 + floor(random() * 32)::int, 1);
    END LOOP;
    -- Letras e números: pelo menos um de cada nos 6 caracteres
    CONTINUE WHEN substr(candidato, 3) !~ '[0-9]' OR substr(candidato, 3) !~ '[A-Z]';
    EXIT WHEN NOT EXISTS (SELECT 1 FROM utilizadores WHERE nome_utilizador = candidato);
  END LOOP;
  RETURN candidato;
END $$;

CREATE FUNCTION utilizadores_nome_pj() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.nome_utilizador IS NULL AND NEW.escola_id IS NOT NULL AND NEW.perfil NOT IN ('aluno', 'encarregado') THEN
    NEW.nome_utilizador := gerar_nome_utilizador();
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER utilizadores_nome_pj BEFORE INSERT ON utilizadores
  FOR EACH ROW EXECUTE FUNCTION utilizadores_nome_pj();

-- As contas que já existem recebem também o seu (continuam a poder entrar com o email)
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT id FROM utilizadores
           WHERE escola_id IS NOT NULL AND perfil NOT IN ('aluno', 'encarregado') AND nome_utilizador IS NULL LOOP
    UPDATE utilizadores SET nome_utilizador = gerar_nome_utilizador() WHERE id = r.id;
  END LOOP;
END $$;
