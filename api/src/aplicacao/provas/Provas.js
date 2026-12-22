import { Provas, nomeProva } from '../../dominio/provas/index.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

/**
 * Base dos casos de uso das datas das provas (Fase 3). Dependências (injecção manual pelo construtor):
 *   repositorio  RepositorioProvas da ligação do pedido (consultas e emTransaccao)
 *   turmas       { obterTurmaAcessivel(u, turmaId) }  a turma, se o utilizador a pode ver
 *   acesso       { exigirLeitura(u, turma, disciplinaId), exigirProfessor(u, turma, disciplinaId) }
 *   camel        converte as linhas para camelCase
 *
 * Auditoria (Fase 4, F4.2): os casos de uso registam o evento na unidade de trabalho (ou publicam-no com
 * repositorio.publicar, sem transacção) e o observador grava-o.
 *
 * Responsabilidade única: cada subclasse é uma operação. Inversão de dependências: sem SQL nem Express.
 */
export class CasoDeUsoProvas {
  constructor({ repositorio, turmas, acesso, camel }) {
    Object.assign(this, { repositorio, turmas, acesso, camel });
  }

  get consultas() { return this.repositorio.consultas; }

  async datas(turmaId, disciplinaId, trimestre) {
    return Provas.datas(await this.consultas.datas(turmaId, disciplinaId, trimestre));
  }
}

/** As datas marcadas de uma disciplina da turma, num trimestre. */
export class ObterDatasProvas extends CasoDeUsoProvas {
  async executar(u, turmaId, disciplinaId, trimestre) {
    const turma = await this.turmas.obterTurmaAcessivel(u, turmaId);
    this.acesso.exigirLeitura(u, turma, disciplinaId);
    return this.datas(turmaId, disciplinaId, trimestre);
  }
}

/** Só o professor da disciplina marca as datas; uma data vazia (null) apaga a marcação. Fica na auditoria. */
export class DefinirDatasProvas extends CasoDeUsoProvas {
  async executar(u, turmaId, disciplinaId, trimestre, datas) {
    const turma = await this.turmas.obterTurmaAcessivel(u, turmaId);
    this.acesso.exigirProfessor(u, turma, disciplinaId);
    Provas.exigirDentroDoTrimestre(datas, trimestre, await this.consultas.trimestre(turma.ano_lectivo_id, trimestre));
    // O «antes» lê-se como na consulta (o professor da disciplina também a pode ler)
    const antes = await new ObterDatasProvas(this).executar(u, turmaId, disciplinaId, trimestre);
    const { npp, npt } = datas;
    await this.repositorio.emTransaccao(async (uow, eventos) => {
      for (const [prova, data] of Provas.alteracoes(datas)) {
        if (data === null) await uow.desmarcar(turmaId, disciplinaId, trimestre, prova);
        else await uow.marcar({ escolaId: u.escolaId, turmaId, disciplinaId, trimestre, prova, data, marcadaPor: u.id });
      }
      eventos.registar(new DadosAlterados(u, {
        entidade: 'turma', entidadeId: turmaId, accao: 'datas_provas', antes, depois: { disciplinaId, trimestre, npp, npt },
      }));
    });
    return new ObterDatasProvas(this).executar(u, turmaId, disciplinaId, trimestre);
  }
}

/** Próximas provas de uma turma (a partir de hoje), para o portal do aluno e do encarregado. */
export class ProximasProvas extends CasoDeUsoProvas {
  async executar(turmaId, { limite = 8 } = {}) {
    return this.camel(await this.consultas.proximas(turmaId, limite))
      .map(({ tecnico, ...p }) => ({ ...p, nome: nomeProva(p.prova, tecnico) }));
  }
}
