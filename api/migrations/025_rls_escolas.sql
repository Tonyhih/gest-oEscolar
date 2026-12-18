-- Isolamento entre escolas com Row-Level Security (docs/08-arquitectura-alvo.md, D1, fase 1).
--
-- A API (papel pjschool_app) diz em cada pedido de que escola é: set_config('app.escola_id', ...).
-- Cada tabela com escola_id só mostra e só aceita as linhas dessa escola. Sem escola definida não se
-- vê nenhuma linha. O papel pjschool_plataforma (sem login) vê todas as escolas: a API só passa para ele
-- nas rotas do administrador da plataforma e nas entradas públicas (login, activar, recuperar), que
-- procuram a conta antes de saber de que escola é.
--
-- O dono das tabelas (migrações, seed) não fica sujeito à RLS (não se usa FORCE ROW LEVEL SECURITY).
-- As chaves estrangeiras compostas (escola_id, id) continuam a ser a segunda barreira.

-- As vistas com security_invoker (fim deste ficheiro) só existem a partir do PostgreSQL 15: sem elas a
-- vista leria as tabelas como o dono, sem RLS. Antes de mudar alguma coisa, recusa uma versão antiga.
DO $$ BEGIN
  IF current_setting('server_version_num')::int < 150000 THEN
    RAISE EXCEPTION 'A RLS das escolas precisa do PostgreSQL 15 ou mais recente (este é o %).', current_setting('server_version');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pjschool_plataforma') THEN
    CREATE ROLE pjschool_plataforma NOLOGIN;
  END IF;
END $$;

-- A escola do pedido (NULL quando não há). current_setting devolve '' depois de um RESET.
-- As políticas usam (SELECT escola_do_pedido()): calcula-se uma vez por consulta e não linha a linha.
CREATE FUNCTION escola_do_pedido() RETURNS uuid
LANGUAGE sql STABLE PARALLEL SAFE AS $$
  SELECT nullif(current_setting('app.escola_id', true), '')::uuid
$$;

-- Todas as tabelas com a coluna escola_id (as que vierem depois têm de fazer o mesmo: há um teste que
-- falha se alguma ficar sem RLS)
DO $$
DECLARE t text;
BEGIN
  FOR t IN
    SELECT c.table_name FROM information_schema.columns c
    JOIN information_schema.tables tb ON tb.table_schema = c.table_schema AND tb.table_name = c.table_name
    WHERE c.table_schema = 'public' AND c.column_name = 'escola_id' AND tb.table_type = 'BASE TABLE'
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY escola_do_pedido ON %I USING (escola_id = (SELECT escola_do_pedido())) WITH CHECK (escola_id = (SELECT escola_do_pedido()))', t);
    EXECUTE format('CREATE POLICY plataforma ON %I TO pjschool_plataforma USING (true) WITH CHECK (true)', t);
  END LOOP;
END $$;

-- A própria escola
ALTER TABLE escolas ENABLE ROW LEVEL SECURITY;
CREATE POLICY escola_do_pedido ON escolas USING (id = (SELECT escola_do_pedido())) WITH CHECK (id = (SELECT escola_do_pedido()));
CREATE POLICY plataforma ON escolas TO pjschool_plataforma USING (true) WITH CHECK (true);

-- Tabelas sem escola_id que pertencem a uma escola através de outra tabela (que já tem RLS)
ALTER TABLE avisos_lidos ENABLE ROW LEVEL SECURITY;
CREATE POLICY escola_do_pedido ON avisos_lidos
  USING (EXISTS (SELECT 1 FROM avisos a WHERE a.id = avisos_lidos.aviso_id))
  WITH CHECK (EXISTS (SELECT 1 FROM avisos a WHERE a.id = avisos_lidos.aviso_id));
CREATE POLICY plataforma ON avisos_lidos TO pjschool_plataforma USING (true) WITH CHECK (true);

ALTER TABLE pedidos_idempotentes ENABLE ROW LEVEL SECURITY;
CREATE POLICY escola_do_pedido ON pedidos_idempotentes
  USING (EXISTS (SELECT 1 FROM utilizadores u WHERE u.id = pedidos_idempotentes.utilizador_id))
  WITH CHECK (EXISTS (SELECT 1 FROM utilizadores u WHERE u.id = pedidos_idempotentes.utilizador_id));
CREATE POLICY plataforma ON pedidos_idempotentes TO pjschool_plataforma USING (true) WITH CHECK (true);

-- Ficam sem RLS, por não pertencerem a uma escola: migracoes e classes_catalogo (só leitura para a API),
-- sessoes_terminadas e tentativas_entrada (identificadores de sessão e contadores de tentativas).

-- As vistas passam a ler as tabelas com as permissões (e a RLS) de quem consulta, não as do dono
ALTER VIEW v_resultados_disciplina SET (security_invoker = true);
