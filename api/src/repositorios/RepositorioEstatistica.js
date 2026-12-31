import { RepositorioBase } from './RepositorioBase.js';

/**
 * Estatística anónima dos aparelhos (migração 059): contadores por dia, browser e sistema.
 * Sem utilizador, escola nem IP. Corre no contexto do sistema (entrada pública) ou da plataforma (consulta).
 */
export class RepositorioEstatistica extends RepositorioBase {
  /** Mais um aparelho neste dia com este browser e sistema. */
  contar(dia, a) {
    return this.um(`
      INSERT INTO estatistica_aparelhos AS e (dia, browser, versao, sistema, versao_sistema, movel, sem_gap_flex, com_polyfills)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      ON CONFLICT (dia, browser, versao, sistema, versao_sistema, movel, sem_gap_flex, com_polyfills)
      DO UPDATE SET aparelhos = e.aparelhos + 1
      RETURNING aparelhos`,
    [dia, a.browser, a.versao, a.sistema, a.versaoSistema, a.movel, a.semGapFlex, a.comPolyfills]);
  }

  /** Os contadores desde o dia dado, somados por browser e sistema (os mais usados primeiro). */
  desde(dia) {
    return this.todos(`
      SELECT browser, versao, sistema, versao_sistema, movel, sem_gap_flex, com_polyfills,
             sum(aparelhos)::int AS aparelhos, count(DISTINCT dia)::int AS dias
      FROM estatistica_aparelhos WHERE dia >= $1
      GROUP BY browser, versao, sistema, versao_sistema, movel, sem_gap_flex, com_polyfills
      ORDER BY aparelhos DESC, browser, versao`, [dia]);
  }
}
