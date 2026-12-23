import { camel } from '../../util/sql.js';
import { naoEncontrado, proibido, regra } from '../../middleware/erros.js';
import { Falta } from '../../dominio/faltas/index.js';
import { ConflitoDeVersao } from '../../dominio/partilhado/erros.js';
import { CasoDeUsoFaltas } from './CasoDeUsoFaltas.js';
import { DadosAlterados, FaltasMarcadas, FaltaDisciplinarMarcada } from '../../dominio/partilhado/eventos.js';

/**
 * RF35: regista as faltas de uma aula. `matriculas` são os alunos que faltaram; as faltas injustificadas de
 * outros alunos nessa aula passam a «anulada» (nunca se apagam). Os encarregados de quem passa do limite são avisados
 * pelo observador dos avisos (F4.3), que reage ao FaltasMarcadas na mesma transacção.
 * Com `versao` (a última alteração das faltas da aula que a pessoa viu), recusa a gravação se mudaram depois: uma lista
 * desactualizada (rede lenta, ou guardada sem rede) não desfaz o que foi gravado entretanto, noutro aparelho.
 */
export class MarcarFaltas extends CasoDeUsoFaltas {
  async executar(u, turmaId, disciplinaId, data, matriculas, versao) {
    const { trimestre } = await this.aulaRegistavel(u, turmaId, disciplinaId, data);
    const unicas = [...new Set(matriculas)];
    if ((await this.consultas.contarMatriculasActivas(turmaId, unicas)) !== unicas.length) {
      throw regra('Há matrículas que não pertencem a esta turma ou não estão activas.');
    }
    await this.repositorio.emTransaccao(async (uow, eventos) => {
      if (versao && await uow.aulaAlteradaDepois({ turmaId, disciplinaId, data, versao })) {
        throw new ConflitoDeVersao('As faltas desta aula foram alteradas depois de as abrir (noutro aparelho ou por outra pessoa). Recarregue para ver o que mudou, ou grave por cima.');
      }
      await uow.anularFaltasDosOutros(turmaId, disciplinaId, data, unicas);
      for (const m of unicas) {
        await uow.gravarFaltaPresenca({ escolaId: u.escolaId, matriculaId: m, disciplinaId, data, trimestre, registadaPor: u.id });
      }
      eventos.registar(new FaltasMarcadas(u, { turmaId, disciplinaId, data, trimestre, matriculas: unicas }));
    });
    return camel(await this.consultas.faltasDaAula(turmaId, disciplinaId, data));
  }
}

/** RF37: as faltas da turma; o professor que não é director de turma só vê as das suas disciplinas. */
export class ListarFaltas extends CasoDeUsoFaltas {
  async executar(u, turmaId, { aluno, trimestre }) {
    const turma = await this.turmaAcessivel(u, turmaId);
    const disciplinas = u.perfil === 'professor' && !turma.ehDirectorTurma ? turma.disciplinasDoProfessor : null;
    return camel(await this.consultas.faltasDaTurma(turmaId, { disciplinas, aluno, trimestre }));
  }
}

/** RF36: só o director de turma justifica (regra da Falta). */
export class JustificarFalta extends CasoDeUsoFaltas {
  async executar(u, faltaId, { motivo }) {
    const f = await this.consultas.faltaComTurma(faltaId, u.escolaId);
    if (!f) throw naoEncontrado('Falta');
    const mudanca = Falta.daLinha(f).justificar(u, motivo);
    await this.repositorio.emTransaccao(async (uow, eventos) => {
      await uow.justificarFalta(faltaId, mudanca, u.id);
      eventos.registar(new DadosAlterados(u, { entidade: 'falta', entidadeId: faltaId, accao: 'justificar', justificacao: motivo }));
    });
    return camel(await this.consultas.faltaFormatada(faltaId));
  }
}

/** RF37: totais por aluno e disciplina no trimestre (só o director de turma, entre os professores). */
export class ResumoFaltas extends CasoDeUsoFaltas {
  async executar(u, turmaId, trimestre) {
    const turma = await this.turmaAcessivel(u, turmaId);
    if (u.perfil === 'professor' && !turma.ehDirectorTurma) throw proibido('Só o director de turma vê o resumo de faltas.');
    return camel(await this.consultas.resumoDaTurma(turmaId, trimestre));
  }
}

/**
 * Falta vermelha (disciplinar): o professor da disciplina marca-a por indisciplina na aula, com a ocorrência.
 * Se o aluno já tinha falta de presença nessa aula, passa a disciplinar. O encarregado é avisado no portal pelo
 * observador dos avisos (F4.3), que reage ao FaltaDisciplinarMarcada.
 */
export class MarcarFaltaDisciplinar extends CasoDeUsoFaltas {
  async executar(u, turmaId, disciplinaId, { matricula, data, ocorrencia }) {
    const { trimestre } = await this.aulaRegistavel(u, turmaId, disciplinaId, data);
    const m = await this.consultas.matriculaActiva(matricula, turmaId);
    if (!m) throw regra('O aluno não pertence a esta turma ou a matrícula não está activa.');
    const id = await this.repositorio.emTransaccao(async (uow, eventos) => {
      const existente = await uow.faltaNaAula(matricula, disciplinaId, data);
      Falta.exigirDisciplinarNova(existente ? Falta.daLinha(existente) : null);
      const faltaId = await uow.gravarFaltaDisciplinar({
        escolaId: u.escolaId, matriculaId: matricula, disciplinaId, data, trimestre, registadaPor: u.id, ocorrencia,
      });
      const disciplina = await uow.nomeDaDisciplina(disciplinaId);
      eventos.registar(new FaltaDisciplinarMarcada(u, {
        faltaId, matriculaId: matricula, alunoId: m.aluno_id, aluno: m.nome, disciplinaId, disciplina, data, trimestre, ocorrencia,
      }));
      return faltaId;
    });
    return camel(await this.consultas.faltaFormatada(id));
  }
}

/** Só o director anula uma falta vermelha (marcada por engano), com motivo (a rota decide quem). */
export class AnularFaltaDisciplinar extends CasoDeUsoFaltas {
  async executar(u, faltaId, { motivo }) {
    const f = await this.consultas.falta(faltaId, u.escolaId);
    if (!f) throw naoEncontrado('Falta');
    const mudanca = Falta.daLinha(f).anular(motivo);
    await this.repositorio.emTransaccao(async (uow, eventos) => {
      await uow.mudarEstado(faltaId, mudanca);
      eventos.registar(new DadosAlterados(u, { entidade: 'falta', entidadeId: faltaId, accao: 'anular_falta_disciplinar', justificacao: motivo }));
    });
    return { id: faltaId, estado: 'anulada' };
  }
}
