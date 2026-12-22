import { Eliminacao } from '../../dominio/apagar/index.js';
import { RegistoEmUso } from '../../repositorios/RepositorioApagar.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

/**
 * Base dos casos de uso de apagar (Fase 3). Dependências (injecção manual pelo construtor):
 *   repositorio  RepositorioApagar da ligação do pedido (consultas e emTransaccao)
 *   coordenacao  { verificar(u, cursoId) }  o coordenador só gere os planos dos cursos que coordena
 *   camel        converte as linhas para camelCase (o «antes» da auditoria)
 *
 * Auditoria (Fase 4, F4.2): os casos de uso registam o evento na unidade de trabalho (ou publicam-no com
 * repositorio.publicar, sem transacção) e o observador grava-o.
 *
 * Responsabilidade única: cada subclasse apaga um tipo de registo. A configuração que só existe por causa do
 * registo vai com ele, numa transacção, e fica tudo na auditoria.
 */
export class CasoDeUsoApagar {
  constructor({ repositorio, coordenacao, camel }) {
    Object.assign(this, { repositorio, coordenacao, camel });
  }

  get consultas() { return this.repositorio.consultas; }

  /** Corre a eliminação numa transacção; um registo ainda em uso dá 409 com o motivo e a sugestão. */
  async apagarComMotivo(nome, sugestao, fn) {
    try {
      return await this.repositorio.emTransaccao(fn);
    } catch (e) {
      if (e instanceof RegistoEmUso) throw Eliminacao.emUso(nome, e.tabela, sugestao);
      throw e;
    }
  }

  /** Apaga e regista o evento na unidade de trabalho: o observador grava a auditoria na mesma transacção. */
  apagarERegistar(nome, sugestao, u, entidade, id, apagar, antes) {
    return this.apagarComMotivo(nome, sugestao, async (uow, eventos) => {
      await apagar(uow);
      const anterior = typeof antes === 'function' ? await antes(uow) : antes;
      eventos.registar(new DadosAlterados(u, { entidade, entidadeId: id, accao: 'apagar', antes: anterior }));
    });
  }
}

export class ApagarTurma extends CasoDeUsoApagar {
  async executar(u, id) {
    const t = await this.consultas.turma(id, u.escolaId);
    Eliminacao.existe(t, 'Turma');
    const nome = `a turma ${t.nome}`;
    Eliminacao.turma(nome, await this.consultas.alunosDaTurma(id));
    return this.apagarERegistar(nome, 'A turma fica no histórico da escola.', u, 'turma', id, (uow) => uow.apagarTurma(id), this.camel(t));
  }
}

/** Contas da equipa (professores e restante equipa). Desactivar é a alternativa quando já há histórico. */
export class ApagarConta extends CasoDeUsoApagar {
  async executar(u, id) {
    Eliminacao.naoAPropria(u.id, id);
    const alvo = await this.consultas.utilizador(id, u.escolaId);
    Eliminacao.conta(alvo);
    const nome = `a conta de ${alvo.nome}`;
    const prof = await this.consultas.professorDaConta(id);
    if (prof) {
      const turmas = await this.consultas.turmasDoProfessor(prof.id);
      Eliminacao.professor(nome, { turmas, dirige: turmas ? 0 : await this.consultas.turmasDirigidas(prof.id) });
    }
    return this.apagarERegistar(nome, 'Desactive a conta em vez de a apagar: deixa de entrar e o histórico mantém-se.', u,
      'utilizador', id, (uow) => uow.apagarConta(id, prof?.id),
      { nome: alvo.nome, perfil: alvo.perfil, email: alvo.email, nomeUtilizador: alvo.nome_utilizador });
  }
}

export class ApagarAno extends CasoDeUsoApagar {
  async executar(u, id) {
    const a = await this.consultas.ano(id, u.escolaId);
    Eliminacao.existe(a, 'Ano lectivo');
    Eliminacao.ano(a, a.activo ? 0 : await this.consultas.turmasDoAno(id));
    return this.apagarERegistar(`o ano lectivo ${a.designacao}`, '', u, 'ano_lectivo', id, (uow) => uow.apagarAno(id), this.camel(a));
  }
}

export class ApagarClasse extends CasoDeUsoApagar {
  async executar(u, id) {
    const c0 = await this.consultas.classe(id, u.escolaId);
    Eliminacao.existe(c0, 'Classe');
    const nome = `a ${c0.nome_catalogo}`;
    Eliminacao.classe(nome, await this.consultas.turmasDaClasse(id));
    return this.apagarERegistar(nome, '', u, 'classe', id, (uow) => uow.apagarClasse(id), this.camel(c0));
  }
}

export class ApagarCurso extends CasoDeUsoApagar {
  async executar(u, id) {
    const c0 = await this.consultas.curso(id, u.escolaId);
    Eliminacao.existe(c0, 'Curso');
    const nome = `o curso ${c0.nome}`;
    Eliminacao.curso(nome, await this.consultas.turmasDoCurso(id));
    return this.apagarERegistar(nome, '', u, 'curso', id, (uow) => uow.apagarCurso(id), this.camel(c0));
  }
}

export class ApagarDisciplina extends CasoDeUsoApagar {
  async executar(u, id) {
    const d = await this.consultas.disciplina(id, u.escolaId);
    Eliminacao.existe(d, 'Disciplina');
    const nome = `a disciplina ${d.nome}`;
    Eliminacao.disciplina(nome, await this.consultas.planosDaDisciplina(id));
    return this.apagarERegistar(nome, '', u, 'disciplina', id, (uow) => uow.apagarDisciplina(id), this.camel(d));
  }
}

export class ApagarPlano extends CasoDeUsoApagar {
  async executar(u, id) {
    const p = await this.consultas.plano(id, u.escolaId);
    Eliminacao.existe(p, 'Plano curricular');
    await this.coordenacao.verificar(u, p.curso_id);
    const nome = Eliminacao.nomeDoPlano(p);
    Eliminacao.plano(nome, await this.consultas.turmasDoPlano(p.classe_id, p.curso_id));
    let disciplinas;
    return this.apagarERegistar(nome, '', u, 'plano_curricular', id,
      async (uow) => { disciplinas = await uow.disciplinasDoPlano(id); await uow.apagarPlano(id); },
      () => ({ ...this.camel(p), disciplinas: this.camel(disciplinas) }));
  }
}

export class ApagarRubrica extends CasoDeUsoApagar {
  async executar(u, id) {
    const r = await this.consultas.rubrica(id, u.escolaId);
    Eliminacao.existe(r, 'Rubrica');
    const nome = `«${r.nome}»`;
    Eliminacao.rubrica(nome, await this.consultas.cobrancasDaRubrica(id));
    return this.apagarERegistar(nome, 'Desactive-a em vez de a apagar.', u, 'rubrica', id, (uow) => uow.apagarRubrica(id), this.camel(r));
  }
}
