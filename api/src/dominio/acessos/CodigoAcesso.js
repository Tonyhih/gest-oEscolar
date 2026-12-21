/**
 * Códigos de acesso ao portal (encarregados e alunos), sem SQL, HTTP nem criptografia: quem chama dá os bytes
 * aleatórios e faz o HMAC (aplicacao/acessos/CasoDeUsoAcessos.js). Fase 1 do plano de refatoração (F1.1).
 *
 * Há dois usos:
 *  - o formato dos códigos que a escola entrega (a palavra-passe provisória «K7PQ-4XZM» e o código de
 *    recuperação de 3 grupos): métodos estáticos;
 *  - os códigos de activação antigos, guardados na tabela codigos_acesso até caducarem: uma instância por
 *    linha, que diz se o código ainda serve e se pode repor a palavra-passe de uma conta que já existe.
 */
export class CodigoAcesso {
  /** Sem I, O, 0 e 1, que se confundem ao ler. */
  static ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  /**
   * Código legível em grupos de 4 («K7PQ-4XZM»), a partir de bytes aleatórios (pelo menos grupos × 4).
   * @param {Uint8Array|number[]} bytes
   * @param {number} grupos
   */
  static deBytes(bytes, grupos) {
    if (!Number.isInteger(grupos) || grupos < 1) throw new TypeError(`Número de grupos inválido: ${grupos}`);
    if (!bytes || bytes.length < grupos * 4) throw new TypeError('Faltam bytes aleatórios para o código.');
    const letras = [...bytes].slice(0, grupos * 4).map((b) => CodigoAcesso.ALFABETO[b % CodigoAcesso.ALFABETO.length]);
    return Array.from({ length: grupos }, (_, i) => letras.slice(i * 4, i * 4 + 4).join('')).join('-');
  }

  /** Só letras e algarismos, em maiúsculas: «k7pq 4xzm» e «K7PQ-4XZM» são o mesmo código. */
  static limpar(codigo) {
    return String(codigo).toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  /**
   * O texto escrito no campo da palavra-passe é um código da escola (8 letras e algarismos, com ou sem
   * espaços e hífen)? Devolve-o na forma «XXXX-XXXX», ou null se não for.
   */
  static comoPalavraPasseProvisoria(texto) {
    const t = String(texto ?? '').trim();
    if (!/^[A-Za-z0-9][A-Za-z0-9 -]*$/.test(t)) return null;
    const limpo = CodigoAcesso.limpar(t);
    return limpo.length === 8 ? `${limpo.slice(0, 4)}-${limpo.slice(4)}` : null;
  }

  #usadoEm;
  #expiraEm;
  #criadorPerfil;
  #escolaActiva;

  /**
   * @param {{ usadoEm?: Date|string|null, expiraEm: Date|string, criadorPerfil?: string|null, escolaActiva: boolean }} dados
   */
  constructor({ usadoEm = null, expiraEm, criadorPerfil = null, escolaActiva }) {
    if (expiraEm === null || expiraEm === undefined || Number.isNaN(new Date(expiraEm).getTime())) {
      throw new TypeError('Um código de acesso precisa da data em que caduca.');
    }
    this.#usadoEm = usadoEm ? new Date(usadoEm) : null;
    this.#expiraEm = new Date(expiraEm);
    this.#criadorPerfil = criadorPerfil ?? null;
    this.#escolaActiva = Boolean(escolaActiva);
    Object.freeze(this);
  }

  /** Da linha da tabela codigos_acesso (com o perfil de quem o criou e o estado da escola). */
  static daLinha(linha) {
    return new CodigoAcesso({
      usadoEm: linha.usado_em, expiraEm: linha.expira_em, criadorPerfil: linha.criador_perfil,
      escolaActiva: linha.escola_estado === 'activo',
    });
  }

  /** Para gravar: só o que este objecto pode mudar (o momento em que foi usado). */
  paraLinha() {
    return { usado_em: this.#usadoEm, expira_em: this.#expiraEm };
  }

  get usado() { return this.#usadoEm !== null; }
  get expiraEm() { return this.#expiraEm; }
  get criadoPorProfessor() { return this.#criadorPerfil === 'professor'; }

  /** @param {Date} agora a hora da base de dados, para não depender do relógio do servidor da API */
  expirou(agora) { return this.#expiraEm.getTime() <= new Date(agora).getTime(); }

  /** Ainda serve: não foi usado, não caducou e a escola está activa. */
  serve(agora) { return !this.usado && !this.expirou(agora) && this.#escolaActiva; }

  /**
   * Pode repor a palavra-passe de uma conta que já existe? Nunca se a conta não estiver activa. Um código dado
   * por um professor não repõe a palavra-passe de quem já escolheu a sua: na activação, nunca; ao entrar com o
   * código no ecrã de entrada, só se a conta ainda estiver com a palavra-passe provisória.
   * @param {{ estado: string, trocarPalavraPasse?: boolean }} conta
   * @param {{ aceitarProvisoria?: boolean }} [opcoes]
   */
  podeReporConta(conta, { aceitarProvisoria = false } = {}) {
    if (conta?.estado !== 'activo') return false;
    if (!this.criadoPorProfessor) return true;
    return aceitarProvisoria && Boolean(conta.trocarPalavraPasse);
  }
}
