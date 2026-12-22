import { camel } from '../../util/sql.js';
import { proibido } from '../../middleware/erros.js';
import { RegrasTurma } from '../../dominio/turmas/index.js';
import { CasoDeUsoTurmas } from './CasoDeUsoTurmas.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

/** Os professores atribuídos a cada disciplina da turma (RF20). */
export class ListarAtribuicoes extends CasoDeUsoTurmas {
  async executar(u, turmaId) {
    await this.turmaAcessivel(u, turmaId);
    return camel(await this.consultas.atribuicoesDaTurma(turmaId));
  }
}

/**
 * Troca as atribuições da turma (só disciplinas do plano, um professor por disciplina). O coordenador só
 * nas turmas dos cursos que coordena. As aulas antigas seguem o novo professor.
 */
export class DefinirAtribuicoes extends CasoDeUsoTurmas {
  async executar(u, turmaId, lista) {
    const turma = await this.turmaAcessivel(u, turmaId);
    if (u.perfil === 'coordenador' && !(await this.consultas.coordenaCurso(turma.curso_id, u.id))) {
      throw proibido('Só pode atribuir professores nas turmas dos cursos que coordena.');
    }
    RegrasTurma.exigirAtribuicoesValidas(lista, new Set((await this.disciplinasDe(turma)).map((d) => d.id)));
    await this.repositorio.emTransaccao(async (uow, eventos) => {
      const antes = await uow.atribuicoesSimples(turmaId);
      await uow.substituirAtribuicoes(u.escolaId, turmaId, lista);
      await uow.sincronizarAulas(turmaId);
      eventos.registar(new DadosAlterados(u, {
        entidade: 'turma', entidadeId: turmaId, accao: 'definir_atribuicoes', antes: { antes }, depois: { lista },
      }));
    });
    return new ListarAtribuicoes(this).executar(u, turmaId);
  }
}

/**
 * Painel «Distribuição»: as turmas do ano (sem as de avaliação descritiva e de estágio), as disciplinas do
 * plano de cada uma com a carga horária e o professor atribuído, e os professores da escola com as
 * disciplinas que leccionam. O coordenador vê só as turmas dos cursos que coordena.
 */
export class DistribuicaoProfessores extends CasoDeUsoTurmas {
  async executar(u, { anoLectivo }) {
    const turmas = (await this.listarTurmas(u, { anoLectivo }))
      .filter((t) => !t.avaliacao.avaliacaoQualitativa && !t.avaliacao.apenasEstagio);
    let visiveis = turmas;
    if (u.perfil === 'coordenador') {
      const meus = new Set(await this.consultas.cursosCoordenados(u.escolaId, u.id));
      visiveis = turmas.filter((t) => meus.has(t.cursoId));
    }
    const ids = visiveis.map((t) => t.id);
    const plano = ids.length ? await this.consultas.planoDasTurmas(ids) : [];
    const porTurma = new Map(ids.map((id) => [id, []]));
    for (const r of plano) porTurma.get(r.turma).push({ id: r.id, sigla: r.sigla, nome: r.nome, chave: r.chave, carga: r.carga, professor: r.professor });
    return {
      turmas: visiveis.map((t) => ({ id: t.id, designacao: t.designacao, classeId: t.classeId, cursoId: t.cursoId, disciplinas: porTurma.get(t.id) })),
      professores: await this.consultas.professoresComDisciplinas(u.escolaId),
    };
  }
}
