-- Utilizador da equipa da escola só com números: 4 algarismos (ex.: 4827), mais fácil de ditar e escrever do
-- que «PJ» + 6 letras e números. Único em toda a plataforma (a entrada não pergunta a escola). São aleatórios,
-- para não se adivinhar o de outra pessoa a partir do seu. Quando os de 4 se esgotarem, as contas novas
-- passam a ter 5 (e depois 6); as que já existem não mudam.
-- Todas as contas com o utilizador PJ… recebem o número novo; o PJ… deixa de entrar (o email continua).
ALTER TABLE utilizadores DROP CONSTRAINT IF EXISTS utilizadores_nome_utilizador_check;

-- SECURITY DEFINER: corre como o dono das tabelas, que não está sujeito à RLS. Sem isto, chamada pela API
-- (pjschool_app) só via os utilizadores da própria escola e podia escolher um número já usado noutra escola.
-- Só devolve um número livre: os nomes de utilizador não são segredo.
CREATE OR REPLACE FUNCTION gerar_nome_utilizador() RETURNS text LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  tamanho int := 4;
  falhas int := 0;
  candidato text;
BEGIN
  LOOP
    -- Sem começar por 0: 1000 a 9999 (depois 10000 a 99999)
    candidato := (10 ^ (tamanho - 1) + floor(random() * 9 * 10 ^ (tamanho - 1)))::bigint::text;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM utilizadores WHERE nome_utilizador = candidato);
    falhas := falhas + 1;
    -- Muitas colisões seguidas: este tamanho está quase cheio, passa ao seguinte
    IF falhas >= 200 THEN
      IF tamanho >= 6 THEN RAISE EXCEPTION 'Não há nomes de utilizador livres.'; END IF;
      tamanho := tamanho + 1;
      falhas := 0;
    END IF;
  END LOOP;
  RETURN candidato;
END $$;

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT id FROM utilizadores WHERE nome_utilizador ~ '^PJ' ORDER BY criado_em, id LOOP
    UPDATE utilizadores SET nome_utilizador = gerar_nome_utilizador() WHERE id = r.id;
  END LOOP;
END $$;

ALTER TABLE utilizadores ADD CONSTRAINT utilizadores_nome_utilizador_check CHECK (
  nome_utilizador ~ '^[1-9][0-9]{3,5}$'
  OR (perfil = 'encarregado' AND length(nome_utilizador) <= 48 AND nome_utilizador ~ '^[A-Z0-9][A-Z0-9-]*-[0-9]{2}$'));
