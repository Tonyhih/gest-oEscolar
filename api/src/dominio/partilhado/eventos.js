/**
 * Eventos do domínio (Fase 4, F4.1, padrão Observer). Um caso de uso diz o que aconteceu ("o trimestre foi
 * publicado", "o pagamento foi registado") e os observadores (auditoria, avisos às famílias) reagem, sem o caso de
 * uso os conhecer. Aberto/fechado: um observador novo não muda nenhum caso de uso.
 *
 * Os eventos registam-se na unidade de trabalho e só se publicam no fim dela, DENTRO da mesma transacção e antes do
 * COMMIT (repositorios/RepositorioBase.js): se a operação falhar a meio, nenhum observador corre; se um observador
 * falhar, a operação inteira volta atrás. Assim a auditoria nunca fala de uma operação que não aconteceu.
 *
 * Este ficheiro é domínio puro: não conhece a base de dados. O `contexto` que os observadores recebem (o cliente da
 * transacção) é passado pela camada de repositórios e o domínio não lhe mexe.
 */

/** Base de todos os eventos. `autor` é quem fez a operação ({ id, escolaId }), `dados` o que aconteceu. */
export class EventoDominio {
  /** O nome estável do evento. Sem ele, usa-se o nome da classe. @type {string|undefined} */
  static TIPO;

  /**
   * @param {{ id: string, escolaId?: string|null }} autor
   * @param {Record<string, any>} [dados]
   */
  constructor(autor, dados = {}) {
    if (!autor?.id) throw new TypeError('Um evento do domínio precisa do autor (o utilizador que fez a operação).');
    /** @type {string} */
    this.tipo = new.target.TIPO ?? new.target.name;
    this.autor = Object.freeze({ id: autor.id, escolaId: autor.escolaId ?? null });
    this.dados = Object.freeze({ ...dados });
    Object.freeze(this);
  }

  /** A escola onde aconteceu (a do autor). */
  get escolaId() { return this.autor.escolaId; }

  /**
   * Como o evento fica no registo de auditoria (RNF04): { entidade, entidadeId, accao, antes, depois, justificacao },
   * ou null se não for para auditar. Cada evento sabe descrever-se; o observador da auditoria só grava.
   * @returns {{ entidade: string, entidadeId?: string|null, accao: string, antes?: any, depois?: any, justificacao?: string|null } | null}
   */
  registoAuditoria() { return null; }
}

/**
 * Uma alteração de dados que fica na auditoria tal como o caso de uso a descreve (os módulos de cadastro: turmas,
 * pessoas, estrutura...). Os módulos com um evento próprio (abaixo) usam esse.
 */
export class DadosAlterados extends EventoDominio {
  static TIPO = 'DadosAlterados';

  /** @param {{ id: string, escolaId?: string|null }} autor @param {{ entidade: string, entidadeId?: string|null, accao: string, antes?: any, depois?: any, justificacao?: string|null }} registo */
  constructor(autor, registo) {
    if (!registo?.entidade || !registo?.accao) throw new TypeError('DadosAlterados precisa da entidade e da accao.');
    super(autor, registo);
  }

  registoAuditoria() {
    const { entidade, entidadeId = null, accao, antes = null, depois = null, justificacao = null } = this.dados;
    return { entidade, entidadeId, accao, antes, depois, justificacao };
  }
}

/** A direcção publicou as notas de um trimestre de uma turma (as famílias passam a vê-las). */
export class TrimestrePublicado extends EventoDominio {
  static TIPO = 'TrimestrePublicado';

  /** @param {{ id: string, escolaId?: string|null }} autor @param {{ turmaId: string, trimestre: number }} dados */
  constructor(autor, { turmaId, trimestre }) {
    if (!turmaId || !trimestre) throw new TypeError('TrimestrePublicado precisa da turma e do trimestre.');
    super(autor, { turmaId, trimestre });
  }

  registoAuditoria() {
    return { entidade: 'nota', entidadeId: this.dados.turmaId, accao: 'publicar', depois: { trimestre: this.dados.trimestre } };
  }
}

/** Foi gravada a grelha de notas de uma disciplina num trimestre (pelo professor ou, com acesso mestre, pelo director). */
export class NotasLancadas extends EventoDominio {
  static TIPO = 'NotasLancadas';

  /**
   * @param {{ id: string, escolaId?: string|null }} autor
   * @param {{ turmaId: string, disciplinaId: string, trimestre: number, itens: any[], alteracoes?: any[]|null, pesosAc?: any, accao?: string, justificacao?: string|null }} dados
   *   alteracoes: o que mudou, nota a nota ({ matricula, campo, de, para }), para o professor ver na sua auditoria
   */
  constructor(autor, { turmaId, disciplinaId, trimestre, itens, alteracoes = null, pesosAc = null, accao = 'lancar', justificacao = null }) {
    if (!turmaId || !disciplinaId || !trimestre) throw new TypeError('NotasLancadas precisa da turma, da disciplina e do trimestre.');
    super(autor, { turmaId, disciplinaId, trimestre, itens, alteracoes, pesosAc, accao, justificacao });
  }

  registoAuditoria() {
    const { turmaId, disciplinaId, trimestre, itens, alteracoes, pesosAc, accao, justificacao } = this.dados;
    return { entidade: 'nota', entidadeId: turmaId, accao, justificacao,
      depois: { disciplina: disciplinaId, trimestre, pesosAc, itens, ...(alteracoes ? { alteracoes } : {}) } };
  }
}

/** A secretaria registou o pagamento de uma ou mais cobranças de um aluno (há recibo). */
export class PagamentoRegistado extends EventoDominio {
  static TIPO = 'PagamentoRegistado';

  /**
   * @param {{ id: string, escolaId?: string|null }} autor
   * @param {{ alunoId: string, pagamentoId: string, numeroTexto: string, total: number, metodo: string }} dados
   */
  constructor(autor, { alunoId, pagamentoId, numeroTexto, total, metodo }) {
    if (!alunoId || !pagamentoId) throw new TypeError('PagamentoRegistado precisa do aluno e do pagamento.');
    super(autor, { alunoId, pagamentoId, numeroTexto, total, metodo });
  }

  registoAuditoria() {
    const { alunoId, numeroTexto, total, metodo } = this.dados;
    return { entidade: 'aluno', entidadeId: alunoId, accao: 'registar_pagamento', depois: { recibo: numeroTexto, total, metodo } };
  }
}

/** O director anulou um pagamento (as cobranças voltam a pendentes e o recibo fica anulado). */
export class PagamentoAnulado extends EventoDominio {
  static TIPO = 'PagamentoAnulado';

  /**
   * @param {{ id: string, escolaId?: string|null }} autor
   * @param {{ alunoId: string, pagamentoId: string, numeroTexto: string, total: number, motivo: string }} dados
   */
  constructor(autor, { alunoId, pagamentoId, numeroTexto, total, motivo }) {
    if (!alunoId || !pagamentoId) throw new TypeError('PagamentoAnulado precisa do aluno e do pagamento.');
    super(autor, { alunoId, pagamentoId, numeroTexto, total, motivo });
  }

  registoAuditoria() {
    const { alunoId, numeroTexto, total, motivo } = this.dados;
    return { entidade: 'aluno', entidadeId: alunoId, accao: 'anular_pagamento', antes: { recibo: numeroTexto, total }, justificacao: motivo };
  }
}

/**
 * A escola passou uma nota de crédito que devolve parte de uma factura, ou emitiu um documento no lugar de um que a AGT
 * rejeitou. Serve o aviso à família; a auditoria é a do DadosAlterados que o acompanha.
 */
export class FacturaCorrigida extends EventoDominio {
  static TIPO = 'FacturaCorrigida';

  /**
   * @param {{ id: string, escolaId?: string|null }} autor
   * @param {{ alunoId: string, documentoId: string, numero: string, factura?: string|null, credito?: number|null, substitui?: string|null }} dados
   *   factura e credito: só numa nota de crédito, a que ela rectifica e quanto devolve; substitui: o número do rejeitado
   */
  constructor(autor, { alunoId, documentoId, numero, factura = null, credito = null, substitui = null }) {
    if (!alunoId || !documentoId || !numero) throw new TypeError('FacturaCorrigida precisa do aluno, do documento e do número.');
    super(autor, { alunoId, documentoId, numero, factura, credito, substitui });
  }
}

/** O professor registou as faltas de presença de uma aula (`matriculas` são os alunos que faltaram). */
export class FaltasMarcadas extends EventoDominio {
  static TIPO = 'FaltasMarcadas';

  /**
   * @param {{ id: string, escolaId?: string|null }} autor
   * @param {{ turmaId: string, disciplinaId: string, data: string, trimestre: number, matriculas: string[] }} dados
   */
  constructor(autor, { turmaId, disciplinaId, data, trimestre, matriculas }) {
    if (!turmaId || !disciplinaId || !data) throw new TypeError('FaltasMarcadas precisa da turma, da disciplina e da data.');
    super(autor, { turmaId, disciplinaId, data, trimestre, matriculas: Object.freeze([...matriculas]) });
  }

  registoAuditoria() {
    const { turmaId, disciplinaId, data, matriculas } = this.dados;
    return { entidade: 'falta', entidadeId: turmaId, accao: 'marcar', depois: { disciplina: disciplinaId, data, matriculas: [...matriculas] } };
  }
}

/** O professor marcou uma falta vermelha (disciplinar) a um aluno, com a ocorrência. */
export class FaltaDisciplinarMarcada extends EventoDominio {
  static TIPO = 'FaltaDisciplinarMarcada';

  /**
   * @param {{ id: string, escolaId?: string|null }} autor
   * @param {{ faltaId: string, matriculaId: string, alunoId: string, aluno: string, disciplinaId: string, disciplina: string, data: string, trimestre: number, ocorrencia: string }} dados
   */
  constructor(autor, { faltaId, matriculaId, alunoId, aluno, disciplinaId, disciplina, data, trimestre, ocorrencia }) {
    if (!faltaId || !matriculaId) throw new TypeError('FaltaDisciplinarMarcada precisa da falta e da matrícula.');
    super(autor, { faltaId, matriculaId, alunoId, aluno, disciplinaId, disciplina, data, trimestre, ocorrencia });
  }

  registoAuditoria() {
    const { faltaId, data, ocorrencia } = this.dados;
    return { entidade: 'falta', entidadeId: faltaId, accao: 'falta_disciplinar', depois: { data, ocorrencia } };
  }
}

/**
 * Os observadores de cada tipo de evento. Um observador é uma função (evento, contexto) ou um objecto com
 * tratar(evento, contexto). Correm um de cada vez, pela ordem em que se subscreveram; os de '*' recebem todos os
 * eventos, depois dos do tipo. Monta-se uma vez na raiz de composição e fixa-se.
 */
export class PublicadorEventos {
  #porTipo = new Map();
  #todos = [];
  #fixo = false;

  /**
   * @param {typeof EventoDominio | '*'} tipo  a classe do evento, ou '*' para todos
   * @param {((evento: EventoDominio, contexto: any) => any) | { tratar(evento: EventoDominio, contexto: any): any }} observador
   */
  subscrever(tipo, observador) {
    if (this.#fixo) throw new Error('O publicador de eventos já foi fixado: subscreva na raiz de composição.');
    const tratar = typeof observador === 'function' ? observador : observador?.tratar?.bind(observador);
    if (typeof tratar !== 'function') throw new TypeError('Um observador é uma função ou um objecto com tratar(evento, contexto).');
    if (tipo === '*') { this.#todos.push(tratar); return this; }
    if (!(tipo?.prototype instanceof EventoDominio)) throw new TypeError('Subscreve-se uma classe de evento do domínio ou "*".');
    const nome = tipo.TIPO ?? tipo.name;
    if (!this.#porTipo.has(nome)) this.#porTipo.set(nome, []);
    this.#porTipo.get(nome).push(tratar);
    return this;
  }

  /** Impede novas subscrições (a lista de observadores fica fechada depois da composição). */
  fixar() { this.#fixo = true; return this; }

  /**
   * Entrega o evento a cada observador, à espera de cada um. Um erro num observador pára a entrega e sobe (dentro
   * da transacção, isso desfaz a operação).
   * @param {EventoDominio} evento
   * @param {any} contexto
   */
  async publicar(evento, contexto) {
    for (const tratar of [...(this.#porTipo.get(evento.tipo) ?? []), ...this.#todos]) await tratar(evento, contexto);
  }
}

/**
 * Os eventos de uma operação (uma unidade de trabalho). O caso de uso regista-os enquanto trabalha; no fim, antes
 * do COMMIT, publicam-se todos de uma vez. Depois disso a lista fecha: registar mais é um erro de programação
 * (um evento registado fora da transacção não chegava a nenhum observador).
 */
export class EventosDaOperacao {
  #pendentes = [];
  #fechada = false;

  /** @param {EventoDominio} evento */
  registar(evento) {
    if (this.#fechada) throw new Error('Esta operação já terminou: o evento tem de ser registado dentro da transacção.');
    if (!(evento instanceof EventoDominio)) throw new TypeError('Só se registam eventos do domínio (EventoDominio).');
    this.#pendentes.push(evento);
    return evento;
  }

  /** Os eventos registados e ainda não publicados. */
  get pendentes() { return [...this.#pendentes]; }

  /**
   * Publica os eventos registados, pela ordem em que foram registados, e fecha a lista. Sem eventos, não precisa de
   * publicador; com eventos e sem publicador, é um erro (o evento perdia-se sem ninguém saber).
   * @param {PublicadorEventos | null} publicador
   * @param {any} contexto
   */
  async publicar(publicador, contexto) {
    this.#fechada = true;
    if (!this.#pendentes.length) return;
    if (!publicador) {
      throw new Error(`Há eventos por publicar (${this.#pendentes.map((e) => e.tipo).join(', ')}) e o repositório não tem publicador.`);
    }
    for (const evento of this.#pendentes) await publicador.publicar(evento, contexto);
  }
}
