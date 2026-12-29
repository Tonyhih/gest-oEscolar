import { camel, colunas } from '../../util/sql.js';
import { naoEncontrado } from '../../middleware/erros.js';
import { RegrasTurma } from '../../dominio/turmas/index.js';
import { ApresentadorTurma } from '../../vistas/turmas/ApresentadorTurma.js';
import { CasoDeUsoTurmas } from './CasoDeUsoTurmas.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

export class ListarTurmas extends CasoDeUsoTurmas {
  executar(u, filtros) { return this.listarTurmas(u, filtros); }
}

/**
 * A turma (se o utilizador lhe tem acesso) com os alunos activos. Ao director de turma diz também se tem hoje o
 * acesso mestre do conselho de notas (a API volta a verificá-lo ao gravar).
 */
export class ObterTurma extends CasoDeUsoTurmas {
  async executar(u, id) {
    const t = await this.turmaAcessivel(u, id);
    const mestre = u.perfil === 'professor' && t.ehDirectorTurma && this.conselho ? { acessoMestreConselho: await this.conselho.acessoMestre(id) } : {};
    return { ...ApresentadorTurma.json(t), ...mestre, alunos: camel(await this.consultas.alunosActivos(id)) };
  }
}

export class CriarTurma extends CasoDeUsoTurmas {
  async executar(u, d) {
    const c = this.consultas;
    RegrasTurma.exigirAutorizacaoParaCriar(await c.podeCriarTurmas(u.perfil, u.escolaId));
    const classe = await c.classe(d.classe, u.escolaId);
    if (!classe) throw naoEncontrado('Classe');
    let curso = null;
    if (d.curso) {
      curso = await c.curso(d.curso, u.escolaId);
      if (!curso) throw naoEncontrado('Curso');
    }
    RegrasTurma.exigirCursoDoRamo(classe, curso);
    await this.validarDirectorTurma(c, u, d.directorTurma);
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      const t = await uow.inserirTurma(colunas({
        escolaId: u.escolaId, anoLectivoId: d.anoLectivo, classeId: d.classe, cursoId: d.curso ?? null, nome: d.nome,
        turno: d.turno, sala: d.sala, capacidade: d.capacidade, directorTurmaId: d.directorTurma,
      }));
      eventos.registar(new DadosAlterados(u, { entidade: 'turma', entidadeId: t.id, accao: 'criar', depois: t }));
      return ApresentadorTurma.json(await uow.turma(t.id));
    });
  }
}

export class ActualizarTurma extends CasoDeUsoTurmas {
  async executar(u, id, d) {
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      const antes = await uow.turmaParaAlterar(id, u.escolaId);
      if (!antes) throw naoEncontrado('Turma');
      RegrasTurma.exigirCapacidade(d.capacidade, antes.total_alunos);
      await this.validarDirectorTurma(uow, u, d.directorTurma);
      if (d.turno && d.turno !== antes.turno) await uow.apagarAulas(id);
      const depois = await uow.actualizarTurma(id, u.escolaId, colunas({
        nome: d.nome, turno: d.turno, sala: d.sala, capacidade: d.capacidade, directorTurmaId: d.directorTurma, estado: d.estado,
      }));
      eventos.registar(new DadosAlterados(u, { entidade: 'turma', entidadeId: id, accao: 'actualizar', antes, depois }));
      return ApresentadorTurma.json(await uow.turma(id));
    });
  }
}
