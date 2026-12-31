/**
 * Estatística anónima dos aparelhos. Dependências (injecção manual pelo construtor):
 *   repositorio  RepositorioEstatistica da ligação do pedido
 *   relogio      { hoje() } em AAAA-MM-DD
 *
 * Cada dia tem umas dezenas de linhas (uma por combinação de browser e sistema): a tabela não precisa de limpeza.
 * Decisão: estes contadores não vão para a auditoria. Não têm utilizador nem escola, e um registo por envio
 * guardaria na auditoria o que a tabela não guarda (a hora de cada aparelho).
 */
export class ContarAparelho {
  constructor({ repositorio, relogio }) {
    Object.assign(this, { repositorio, relogio });
  }

  async executar(aparelho) {
    const hoje = this.relogio.hoje();
    await this.repositorio.contar(hoje, aparelho);
  }
}

const DIA_MS = 24 * 60 * 60 * 1000;

/** O resumo dos últimos dias, para o administrador da plataforma. */
export class ResumoAparelhos {
  constructor({ repositorio, relogio }) {
    Object.assign(this, { repositorio, relogio });
  }

  async executar({ dias = 30 } = {}) {
    const hoje = new Date(`${this.relogio.hoje()}T00:00:00Z`);
    const desde = new Date(hoje.getTime() - (dias - 1) * DIA_MS).toISOString().slice(0, 10);
    const linhas = (await this.repositorio.desde(desde)).map((l) => ({
      browser: l.browser, versao: l.versao, sistema: l.sistema, versaoSistema: l.versao_sistema, movel: l.movel,
      semGapFlex: l.sem_gap_flex, comPolyfills: l.com_polyfills, aparelhos: l.aparelhos,
    }));
    const soma = (f) => linhas.filter(f).reduce((t, l) => t + l.aparelhos, 0);
    const porBrowser = new Map();
    for (const l of linhas) porBrowser.set(l.browser, (porBrowser.get(l.browser) ?? 0) + l.aparelhos);
    return {
      desde,
      dias,
      total: soma(() => true),
      moveis: soma((l) => l.movel),
      semGapFlex: soma((l) => l.semGapFlex),
      comPolyfills: soma((l) => l.comPolyfills),
      browsers: [...porBrowser].map(([browser, aparelhos]) => ({ browser, aparelhos })).sort((a, b) => b.aparelhos - a.aparelhos),
      linhas,
    };
  }
}
