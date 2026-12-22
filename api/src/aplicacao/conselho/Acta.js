import { naoEncontrado, regra } from '../../middleware/erros.js';
import { ConselhoNotas } from '../../dominio/conselho/index.js';
import { CasoDeUsoConselho } from './CasoDeUsoConselho.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

/** Painel do conselho de notas de uma turma. */
export class ObterConselho extends CasoDeUsoConselho {
  executar(u, turmaId) { return this.painel(u, turmaId); }
}

/** Abre o conselho, depois de publicado o 3.º trimestre. */
export class AbrirConselho extends CasoDeUsoConselho {
  async executar(u, turmaId, { data, presentes = [] }) {
    const turma = await this.turmaParaGerir(u, turmaId);
    ConselhoNotas.exigirAbertura({ terceiroTrimestrePublicado: await this.consultas.terceiroTrimestrePublicado(turmaId) });
    await this.validarPresentes(turma, presentes);
    await this.repositorio.emTransaccao(async (uow, eventos) => {
      ConselhoNotas.exigirAbertura({ terceiroTrimestrePublicado: true, jaExiste: Boolean(await uow.conselhoDaTurma(turmaId, { bloquear: true })) });
      const cn = await uow.inserirConselho({ escolaId: u.escolaId, turmaId, data, presentes, abertoPor: u.id });
      eventos.registar(new DadosAlterados(u, { entidade: 'conselho_notas', entidadeId: cn.id, accao: 'abrir', depois: { turma: turmaId, data, presentes } }));
    });
    return this.painel(u, turmaId);
  }
}

/** Data, presenças e observações da acta. */
export class ActualizarConselho extends CasoDeUsoConselho {
  async executar(u, turmaId, dados) {
    const turma = await this.turmaParaGerir(u, turmaId);
    await this.validarPresentes(turma, dados.presentes);
    await this.repositorio.emTransaccao(async (uow, eventos) => {
      const cn = await this.exigirAberto(uow, turmaId);
      await uow.actualizarConselho(cn.id, dados);
      eventos.registar(new DadosAlterados(u, { entidade: 'conselho_notas', entidadeId: cn.id, accao: 'actualizar',
        antes: { data: cn.data, presentes: cn.presentes, observacoes: cn.observacoes }, depois: dados }));
    });
    return this.painel(u, turmaId);
  }
}

/** Fecha a acta. */
export class FecharConselho extends CasoDeUsoConselho {
  async executar(u, turmaId) {
    await this.turmaParaGerir(u, turmaId);
    await this.repositorio.emTransaccao(async (uow, eventos) => {
      const cn = await this.exigirAberto(uow, turmaId);
      const totais = await uow.totaisVotos(cn.id);
      const { estado } = ConselhoNotas.daLinha(cn).fechar();
      await uow.fecharConselho(cn.id, u.id, estado);
      eventos.registar(new DadosAlterados(u, { entidade: 'conselho_notas', entidadeId: cn.id, accao: 'fechar',
        depois: { votos: totais.n, valores: totais.valores } }));
    });
    return this.painel(u, turmaId);
  }
}

/** Reabre a acta (direcção pedagógica), com o motivo. */
export class ReabrirConselho extends CasoDeUsoConselho {
  async executar(u, turmaId, { motivo }) {
    ConselhoNotas.exigirReabertura(u);
    await this.turmaDoConselho(u, turmaId);
    await this.repositorio.emTransaccao(async (uow, eventos) => {
      const cn = await uow.conselhoDaTurma(turmaId, { bloquear: true });
      if (!cn) throw naoEncontrado('Conselho de notas');
      const { estado } = ConselhoNotas.daLinha(cn).reabrir();
      await uow.reabrirConselho(cn.id, estado);
      eventos.registar(new DadosAlterados(u, { entidade: 'conselho_notas', entidadeId: cn.id, accao: 'reabrir',
        antes: { fechadoEm: cn.fechado_em }, justificacao: motivo }));
    });
    return this.painel(u, turmaId);
  }
}

/**
 * Regista os votos em lote. valores = 0 retira o voto. Um voto soma-se à nota final calculada,
 * que tem de existir (as 3 MT e, nas classes de exame, o exame); a nota votada não passa a escala.
 */
export class VotarConselho extends CasoDeUsoConselho {
  async executar(u, turmaId, itens) {
    const turma = await this.turmaParaGerir(u, turmaId);
    const disciplinas = new Map((await this.disciplinasDe(turma)).map((d) => [d.id, d]));
    await this.repositorio.emTransaccao(async (uow, eventos) => {
      const cn = await this.exigirAberto(uow, turmaId);
      const alteracoes = [];
      for (const [i, it] of itens.entries()) {
        const d = disciplinas.get(it.disciplina);
        if (!d) throw regra(`Voto ${i + 1}: a disciplina não pertence ao plano da turma.`);
        if (!(await uow.matriculaAvaliada(it.matricula, turmaId))) {
          throw regra(`Voto ${i + 1}: a matrícula não é de um aluno avaliado nesta turma.`);
        }
        const r = await uow.notaCalculada(it.matricula, it.disciplina);
        const antes = await uow.voto(it.matricula, it.disciplina);
        if (it.valores === 0) {
          if (!antes) continue;
          await uow.apagarVoto(it.matricula, it.disciplina);
        } else {
          ConselhoNotas.exigirVoto(i + 1, { sigla: d.sigla, notaCalculada: r?.nota_calculada, valores: it.valores, escalaMaxima: turma.escala_maxima });
          await uow.gravarVoto({ escolaId: u.escolaId, conselhoId: cn.id, matriculaId: it.matricula, disciplinaId: it.disciplina,
            valores: it.valores, justificacao: it.justificacao ?? null, registadoPor: u.id });
        }
        alteracoes.push({ matricula: it.matricula, disciplina: d.sigla, notaCalculada: r?.nota_calculada ?? null,
                          antes: antes?.valores ?? 0, depois: it.valores });
      }
      if (alteracoes.length) {
        eventos.registar(new DadosAlterados(u, { entidade: 'conselho_notas', entidadeId: cn.id, accao: 'votar', depois: { votos: alteracoes } }));
      }
    });
    return this.painel(u, turmaId);
  }
}
