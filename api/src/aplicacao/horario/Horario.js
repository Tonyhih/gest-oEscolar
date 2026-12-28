import { naoEncontrado, regra } from '../../dominio/partilhado/erros.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';
import { RegrasHorario, SABADO, TEMPOS_POR_DIA } from '../../dominio/horario/index.js';
import { ApresentadorTurma } from '../../vistas/turmas/ApresentadorTurma.js';

/** Base dos casos de uso do horário. Dependência: repositorio (RepositorioHorario da ligação do pedido). */
class CasoDeUsoHorario {
  constructor({ repositorio }) { this.repositorio = repositorio; }

  /** As turmas do ano com as disciplinas do plano, a carga, o professor e o que a disciplina pede ao horário. */
  async turmasComPlano(consultas, escolaId, anoId) {
    const turmas = (await consultas.turmas(escolaId, anoId)).map(ApresentadorTurma.json);
    const plano = turmas.length ? await consultas.plano(turmas.map((t) => t.id)) : [];
    const porTurma = new Map(turmas.map((t) => [t.id, []]));
    for (const { turma, ...d } of plano) porTurma.get(turma).push({ ...d, ...RegrasHorario.daDisciplina(d.nome) });
    return turmas.map((t) => ({ id: t.id, designacao: t.designacao, turno: t.turno, disciplinas: porTurma.get(t.id) }));
  }
}

/** Tudo o que a página «Horário» precisa para gerar e mostrar: turmas, professores e o horário gravado. */
export class ObterHorario extends CasoDeUsoHorario {
  async executar(u, { anoLectivo }) {
    const c = this.repositorio.consultas;
    const ano = await c.ano(u.escolaId, anoLectivo);
    if (!ano) {
      if (anoLectivo) throw naoEncontrado('Ano lectivo');
      return { anoLectivo: null, aulasAoSabado: await c.aulasAoSabado(u.escolaId), turmas: [], professores: [], horarios: [] };
    }
    const turmas = await this.turmasComPlano(c, u.escolaId, ano.id);
    const horarios = new Map();
    for (const a of turmas.length ? await c.aulas(turmas.map((t) => t.id)) : []) {
      if (a.tempo > TEMPOS_POR_DIA) continue; // aulas do horário antigo, que tinha até dez tempos
      if (!horarios.has(a.turma_id)) horarios.set(a.turma_id, new Map());
      const disciplinas = horarios.get(a.turma_id);
      disciplinas.set(a.disciplina_id, [...(disciplinas.get(a.disciplina_id) ?? []), RegrasHorario.lugar(a.dia, a.tempo)]);
    }
    return {
      anoLectivo: ano,
      aulasAoSabado: await c.aulasAoSabado(u.escolaId),
      turmas,
      professores: await c.professores(u.escolaId),
      horarios: [...horarios].map(([turma, d]) => ({ turma, disciplinas: [...d].map(([disciplina, lugares]) => ({ disciplina, lugares })) })),
    };
  }
}

/** Grava o horário do ano inteiro, com os dias dos professores e o sábado com que foi gerado. */
export class GravarHorario extends CasoDeUsoHorario {
  async executar(u, { anoLectivo, aulasAoSabado, indisponibilidades, horarios }) {
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      const ano = await uow.ano(u.escolaId, anoLectivo);
      if (!ano) throw naoEncontrado('Ano lectivo');
      const daEscola = new Set((await uow.professores(u.escolaId)).map((p) => p.id));
      const indisponiveis = new Map(indisponibilidades.map((i) => [i.professor, new Set(i.dias)]));
      if (indisponiveis.size !== indisponibilidades.length) throw regra('Há professores repetidos nos dias em que não podem vir.');
      if ([...indisponiveis.keys()].some((id) => !daEscola.has(id))) throw naoEncontrado('Professor');

      const turmas = await this.turmasComPlano(uow, u.escolaId, ano.id);
      const aulas = RegrasHorario.exigirValido({ turmas, horarios, indisponiveis, aulasAoSabado });
      if (!aulas.length) throw regra('O horário não tem aulas para gravar.');

      const dias = [...indisponiveis].flatMap(([professor, d]) => [...d].map((dia) => ({ professor, dia })));
      await uow.gravarSabado(u.escolaId, aulasAoSabado);
      await uow.substituirIndisponiveis(u.escolaId, dias);
      await uow.substituirAulas(u.escolaId, ano.id, aulas);
      eventos.registar(new DadosAlterados(u, {
        entidade: 'ano_lectivo', entidadeId: ano.id, accao: 'gravar_horario',
        depois: { aulas: aulas.length, aulasAoSabado, aoSabado: aulas.filter((a) => a.dia === SABADO).length, diasIndisponiveis: dias.length },
      }));
      return { turmas: new Set(aulas.map((a) => a.turma)).size, aulas: aulas.length };
    });
  }
}
