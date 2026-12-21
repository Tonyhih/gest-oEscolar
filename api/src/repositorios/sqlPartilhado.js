// Pedaços de SQL usados por vários repositórios (Fase 3: saíram de services/pessoas.js).

/** Designação curta da turma, ex.: «7.ª A» ou «Iniciação A» (com t = turmas e cc = classes_catalogo). */
export const SQL_DESIGNACAO_TURMA = `
  (CASE WHEN cc.codigo = 'INI' THEN 'Iniciação' ELSE cc.codigo || '.ª' END) || ' ' || t.nome`;

/** Estado do acesso de um encarregado ao portal: activo, código entregue (ainda válido) ou sem acesso. */
export const SQL_ESTADO_ACESSO = (e) => `
  CASE WHEN ${e}.utilizador_id IS NOT NULL THEN
         -- Conta activa; «codigo» enquanto a pessoa ainda não entrou (tem a palavra-passe provisória da escola)
         CASE WHEN EXISTS (SELECT 1 FROM utilizadores uc WHERE uc.id = ${e}.utilizador_id AND uc.trocar_palavra_passe)
           THEN 'codigo' ELSE 'activo' END
       WHEN EXISTS (SELECT 1 FROM codigos_acesso ca WHERE ca.encarregado_id = ${e}.id AND ca.usado_em IS NULL AND ca.expira_em > now())
         THEN 'codigo'
       ELSE 'sem_acesso' END`;
