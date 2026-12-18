import { CasoDeUsoNotas } from './CasoDeUsoNotas.js';
import { LancamentoNotas } from '../../dominio/avaliacao/index.js';

/** RF24, RF25: o professor (ou o director, com acesso mestre) grava a grelha de um trimestre. */
export class LancarNotas extends CasoDeUsoNotas {
  async executar(u, { turmaId, disciplinaId, trimestre, itens, justificacao }) {
    const { turma, regime, escala, acesso } = await this.turma(u, turmaId);
    acesso.exigirLancamento(turma, disciplinaId);
    regime.exigirNotasNumericas();
    await this.exigirDisciplinaDoPlano(turma, disciplinaId);
    (await this.repositorio.estadoTrimestre(turma, trimestre)).exigirLancavel(u, justificacao);

    const lancamento = new LancamentoNotas({ regime, trimestre, itens });
    lancamento.validarEscala(escala);
    await this.exigirMatriculasDaTurma(turma, lancamento.matriculas);

    await this.repositorio.emTransaccao(async (uow) => {
      await uow.gravarNotas({ disciplinaId, trimestre, pesosAc: turma.pesos_ac, lancadaPor: u.id, colunas: lancamento.colunas() });
      await this.auditoria.registar(uow.cliente, u, {
        entidade: 'nota', entidadeId: turmaId, accao: acesso.accao('lancar'),
        depois: { disciplina: disciplinaId, trimestre, pesosAc: turma.pesos_ac, itens: lancamento.itens },
        justificacao: acesso.justificacao(justificacao),
      });
    });
    return this.grelha(turma, disciplinaId, trimestre);
  }
}
