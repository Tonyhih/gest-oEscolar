import { camel } from '../../util/sql.js';
import { naoEncontrado, regra } from '../../middleware/erros.js';
import { RegrasEstrutura } from '../../dominio/estrutura/index.js';
import { CasoDeUsoEstrutura } from './CasoDeUsoEstrutura.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

/** Anos lectivos da escola com os trimestres (RF10), do mais recente para o mais antigo. */
export class ListarAnos extends CasoDeUsoEstrutura {
  async executar(u) { return camel(await this.consultas.anos(u.escolaId)); }
}

export class CriarAno extends CasoDeUsoEstrutura {
  async executar(u, { designacao, trimestres, trimestresPelasDatas = true }) {
    const ts = RegrasEstrutura.validarTrimestres(trimestres);
    const id = await this.repositorio.emTransaccao(async (uow, eventos) => {
      const ano = await uow.inserirAno(u.escolaId, { designacao, trimestresPelasDatas });
      for (const t of ts) await uow.inserirTrimestre(u.escolaId, ano.id, t);
      eventos.registar(new DadosAlterados(u, { entidade: 'ano_lectivo', entidadeId: ano.id, accao: 'criar' }));
      return ano.id;
    });
    return this.obterAno(u, id);
  }
}

export class ActualizarAno extends CasoDeUsoEstrutura {
  async executar(u, id, { designacao, trimestres, trimestresPelasDatas }) {
    const ano = await this.obterAno(u, id);
    const ts = trimestres ? RegrasEstrutura.validarTrimestres(trimestres) : null;
    if (RegrasEstrutura.mudaOAno(ano.designacao, designacao) && (await this.consultas.anoTemMatriculas(id))) {
      throw regra(`O ano lectivo ${ano.designacao} já tem matrículas: só se pode corrigir a designação sem mudar o ano.`);
    }
    await this.repositorio.emTransaccao(async (uow, eventos) => {
      if (designacao) await uow.mudarDesignacao(id, designacao);
      if (trimestresPelasDatas !== undefined) await uow.mudarTrimestresPelasDatas(id, trimestresPelasDatas);
      for (const t of ts ?? []) await uow.actualizarTrimestre(id, t);
      eventos.registar(new DadosAlterados(u, { entidade: 'ano_lectivo', entidadeId: id, accao: 'actualizar', antes: ano,
                                                      depois: { designacao, trimestres: ts, trimestresPelasDatas } }));
    });
    return this.obterAno(u, id);
  }
}

/** Só um ano lectivo activo por escola (o índice único parcial garante-o também na BD). */
export class ActivarAno extends CasoDeUsoEstrutura {
  async executar(u, id) {
    await this.obterAno(u, id);
    await this.repositorio.emTransaccao(async (uow, eventos) => {
      await uow.activarAno(u.escolaId, id);
      eventos.registar(new DadosAlterados(u, { entidade: 'ano_lectivo', entidadeId: id, accao: 'activar' }));
    });
    return this.obterAno(u, id);
  }
}

/** Prazos prolongados de turmas num ano lectivo: [{ turma, trimestre, ate }]. */
export class ListarProlongamentos extends CasoDeUsoEstrutura {
  async executar(u, anoId) {
    await this.obterAno(u, anoId);
    return camel(await this.consultas.prolongamentosDoAno(anoId, u.escolaId));
  }
}

/**
 * Prolonga (ou volta a pôr) o prazo de lançamento de um trimestre só para uma turma (M4). Com `ate` nulo,
 * tira o prolongamento. Fica na auditoria.
 */
export class ProlongarTrimestreTurma extends CasoDeUsoEstrutura {
  async executar(u, turmaId, trimestre, ate) {
    const c = this.consultas;
    const t = await c.turmaComAno(turmaId, u.escolaId);
    if (!t) throw naoEncontrado('Turma');
    if (!(await c.trimestre(t.ano_lectivo_id, trimestre))) throw naoEncontrado('Trimestre');
    const antes = await c.prolongamento(turmaId, trimestre);
    await this.repositorio.emTransaccao(async (uow, eventos) => {
      if (ate) await uow.gravarProlongamento(u.escolaId, turmaId, trimestre, ate, u.id);
      else await uow.apagarProlongamento(turmaId, trimestre);
      eventos.registar(new DadosAlterados(u, { entidade: 'turma', entidadeId: turmaId, accao: 'prolongar_trimestre',
                                                      antes: antes && { trimestre, ate: antes.ate }, depois: { trimestre, ate: ate ?? null } }));
    });
    return { turma: turmaId, trimestre, ate: ate ?? null };
  }
}
