import { ehAccao } from './accoes.js';

/** As subclasses registadas por código (`Perfil.registar`); `Perfil.de` escolhe daqui. */
const REGISTO = new Map();

/**
 * Perfil de um utilizador (Fase 2 do plano de refatoração, ARCHITECTURE §1.3 e §1.4).
 *
 * Classe abstracta: cada perfil é uma subclasse que diz que acções tem (`accoes()`) e o que mostra na
 * página inicial (`painel()`). O código que chama pergunta ao perfil (`perfil.pode('notas.lancar')`) em vez
 * de testar listas de perfis. Os perfis são por composição: um `Utilizador` tem um `Perfil`; o perfil pode
 * mudar (o administrador muda o director) sem o utilizador mudar de classe.
 *
 * Liskov: todos os perfis respondem a tudo. Um perfil que não pode fazer uma coisa responde `false`;
 * quem lança o erro é quem pede (o middleware `exigirPermissao`, o serviço).
 */
export class Perfil {
  #permissoes;

  constructor() {
    if (new.target === Perfil) throw new TypeError('Perfil é abstracto: use Perfil.de(utilizador).');
    const accoes = this.accoes();
    const desconhecida = accoes.find((a) => !ehAccao(a));
    if (desconhecida) throw new TypeError(`Acção desconhecida no perfil ${this.codigo}: ${desconhecida}`);
    this.#permissoes = new Set(accoes);
    Object.freeze(this);
  }

  /** Código guardado na coluna `utilizadores.perfil` (por exemplo, 'director'). */
  /** @returns {string} */
  get codigo() { throw new TypeError(`${this.constructor.name} tem de definir o código.`); }

  /** Nome para mostrar, em português. */
  /** @returns {string} */
  get nome() { throw new TypeError(`${this.constructor.name} tem de definir o nome.`); }

  /** Faz parte da equipa de uma escola (director, subdirectores, secretaria, coordenador, professor). */
  get daEquipa() { return false; }

  /** Acções deste perfil (catálogo em accoes.js). As subclasses acrescentam às da classe de cima. */
  accoes() { return []; }

  /** Acções deste perfil, por ordem alfabética (para o `GET /auth/eu` e o front-end). */
  permissoes() { return Object.freeze([...this.#permissoes].sort()); }

  /**
   * Este perfil pode fazer a acção? Uma acção fora do catálogo é um erro de programação e lança TypeError,
   * para um erro de escrita numa rota não fechar (nem abrir) o acesso sem ninguém dar por isso.
   * @param {string} accao
   */
  pode(accao) {
    if (!ehAccao(accao)) throw new TypeError(`Acção desconhecida: ${accao}`);
    return this.#permissoes.has(accao);
  }

  /** Página inicial deste perfil: 'escola', 'professor', 'plataforma', 'portal' ou null. */
  get vista() { return null; }

  /** Blocos extra do início da escola ('resumoFinancas', 'pedidosAcesso', 'pedidosDocumentos', 'facturasPorResolver'). */
  blocos() { return []; }

  /** Páginas do front-end que este perfil abre (nomes das rotas de web/src/router/index.js). */
  paginas() { return []; }

  /**
   * O que o front-end mostra a este perfil: a página inicial, os blocos extra do início e as páginas
   * (menu e guardas das rotas). O servidor continua a verificar tudo; isto só evita mostrar o que não serve.
   * @returns {{ vista: string | null, blocos: readonly string[], paginas: readonly string[] }}
   */
  painel() {
    return Object.freeze({
      vista: this.vista,
      blocos: Object.freeze([...this.blocos()]),
      paginas: Object.freeze([...new Set(this.paginas())]),
    });
  }

  /**
   * Factory: o perfil de um utilizador, pelo código da coluna `perfil`. Um código que não existe dá o
   * `PerfilSemAcesso` (não pode nada), como antes uma lista de perfis que não o incluía.
   * @param {{ perfil: string } | string} utilizadorOuCodigo
   * @returns {Perfil}
   */
  static de(utilizadorOuCodigo) {
    const codigo = typeof utilizadorOuCodigo === 'string' ? utilizadorOuCodigo : utilizadorOuCodigo?.perfil;
    if (!REGISTO.size) throw new TypeError('Os perfis não estão registados: importe dominio/utilizadores/index.js.');
    const Classe = REGISTO.get(codigo) ?? REGISTO.get(null);
    return new Classe();
  }

  /** Códigos dos perfis registados (sem o perfil sem acesso). */
  static codigos() { return [...REGISTO.keys()].filter((c) => c !== null); }

  /**
   * Regista as subclasses (dominio/utilizadores/index.js). Acrescentar um perfil é escrever a classe e
   * acrescentá-la aqui; nada mais muda. A chave null é o perfil para códigos desconhecidos.
   * @param {Array<typeof Perfil>} classes
   * @param {typeof Perfil} semAcesso
   */
  static registar(classes, semAcesso) {
    for (const Classe of classes) REGISTO.set(new Classe().codigo, Classe);
    REGISTO.set(null, semAcesso);
  }
}
