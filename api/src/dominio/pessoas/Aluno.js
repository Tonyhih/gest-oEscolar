import { proibido, regra } from '../partilhado/erros.js';

/**
 * Aluno (F1.2): o número de processo, o que cada perfil pode ver da ficha (Lei 22/11, protecção de dados) e a
 * lista de encarregados. Sem SQL nem HTTP; os serviços guardam e lêem a ficha.
 */
export class Aluno {
  /** Lei 22/11: um professor não precisa da morada, do documento nem da filiação do aluno. */
  static CAMPOS_PRIVADOS = Object.freeze([
    'documentoTipo', 'documentoNumero', 'morada', 'telefone', 'naturalidade', 'nomePai', 'nomeMae', 'municipioNaturalidade',
    'provinciaNaturalidade', 'documentoEmissaoLocal', 'documentoEmissaoData', 'nacionalidade',
    'documentoEmissaoEntidade',
  ]);

  /** O número de processo seguinte da escola quando a secretaria não indica um: CODIGO-0001, CODIGO-0002… */
  static numeroProcessoSeguinte(codigoEscola, alunosNaEscola) {
    if (!codigoEscola) throw new TypeError('Falta o código da escola.');
    const n = Number(alunosNaEscola);
    if (!Number.isInteger(n) || n < 0) throw new TypeError(`Número de alunos inválido: ${alunosNaEscola}`);
    return `${codigoEscola}-${String(n + 1).padStart(4, '0')}`;
  }

  /** Os campos da ficha a partir do pedido: o documento chega como { tipo, numero }. */
  static camposDoPedido({ documento, ...dados }) {
    return {
      ...dados,
      documentoTipo: documento === undefined ? undefined : documento?.tipo ?? null,
      documentoNumero: documento === undefined ? undefined : documento?.numero ?? null,
    };
  }

  /** O professor (director de turma) só lista os alunos das turmas que dirige. */
  static exigirListagemPor(utilizador, turmaId) {
    if (utilizador.perfil !== 'professor') return;
    if (!turmaId || !utilizador.turmasDirigidas.includes(turmaId)) throw proibido('Só pode consultar os alunos das turmas que dirige.');
  }

  /**
   * RF16: a lista de encarregados de um aluno tem no máximo um principal e nenhum repetido.
   * @param {{ encarregado: string, principal?: boolean }[]} lista
   */
  static exigirEncarregados(lista) {
    if (lista.filter((e) => e.principal).length > 1) throw regra('Só pode haver um encarregado principal.');
    if (new Set(lista.map((e) => e.encarregado)).size !== lista.length) throw regra('Encarregado repetido.');
  }

  #id;
  #turmas;

  /** @param {{ id: string, turmas?: string[] }} dados as turmas em que o aluno tem ou teve matrícula */
  constructor({ id, turmas = [] }) {
    if (!id) throw new TypeError('Um aluno tem um identificador.');
    this.#id = id;
    this.#turmas = Object.freeze([...turmas]);
    Object.freeze(this);
  }

  static daLinha(linha) { return new Aluno({ id: linha.id, turmas: linha.turmas ?? [] }); }

  get id() { return this.#id; }
  get turmas() { return this.#turmas; }

  /** Um professor só consulta a ficha de um aluno de uma turma que dirige. */
  exigirConsultaPor(utilizador) {
    if (utilizador.perfil === 'professor' && !this.#turmas.some((t) => utilizador.turmasDirigidas.includes(t))) {
      throw proibido('Só pode consultar os alunos das turmas que dirige.');
    }
  }

  /** A ficha que este utilizador pode ver: ao professor faltam os campos privados. */
  static fichaPara(utilizador, ficha) {
    if (utilizador.perfil !== 'professor') return ficha;
    return Object.fromEntries(Object.entries(ficha).filter(([k]) => !Aluno.CAMPOS_PRIVADOS.includes(k)));
  }
}
