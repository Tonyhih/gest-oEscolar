-- A equipa da escola entra com o utilizador (4 algarismos) ou com o telemóvel, que o director indica ao criar
-- a conta, na lista em Excel ou depois. O email fica na conta só para o confirmar e recuperar a palavra-passe.
-- Muitos professores também são encarregados: o mesmo número pode estar numa conta da equipa e numa de
-- encarregado (a palavra-passe e a opção escolhida na entrada decidem qual). Continua a não poder estar em
-- duas contas de encarregado, nem em duas da equipa.
DROP INDEX IF EXISTS utilizadores_telefone_unico;
CREATE UNIQUE INDEX utilizadores_telefone_unico ON utilizadores (telefone, (perfil = 'encarregado')) WHERE telefone IS NOT NULL;

-- Que destes números já estão numa conta da equipa (de qualquer escola)? A API só vê a sua escola (RLS):
-- sem SECURITY DEFINER, o director podia dar a um professor o número de um professor de outra escola e a
-- conta falhava só ao gravar. Devolve só os números ocupados, nunca de quem são.
CREATE FUNCTION telefones_da_equipa_ocupados(telefones text[], excepto uuid DEFAULT NULL) RETURNS SETOF text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT DISTINCT telefone FROM utilizadores
  WHERE telefone = ANY(telefones) AND perfil <> 'encarregado' AND (excepto IS NULL OR id <> excepto)
$$;
