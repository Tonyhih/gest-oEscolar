import { CasoDeUsoNotas } from './CasoDeUsoNotas.js';
import { LancamentoNotas } from '../../dominio/avaliacao/index.js';
import { ConflitoDeVersao } from '../../dominio/partilhado/erros.js';
import { NotasLancadas } from '../../dominio/partilhado/eventos.js';

/**
 * RF24, RF25: o professor (ou o director, com acesso mestre) grava a grelha de um trimestre. No dia do conselho de
 * notas, com o acesso mestre libertado, também o director de turma, em todas as disciplinas da sua turma.
 * Com `versao` (a última alteração que a pessoa viu), recusa a gravação se outra pessoa gravou a grelha depois
 * disso (F0.10); as gravações da própria pessoa não contam, para a fila sem rede poder enviar várias seguidas.
 */
export class LancarNotas extends CasoDeUsoNotas {
  async executar(u, { turmaId, disciplinaId, trimestre, itens, justificacao, versao }) {
    const { turma, regime, escala, acesso } = await this.turma(u, turmaId);
    acesso.exigirLancamento(turma, disciplinaId);
    this.exigirDoRegime(regime, 'notasNumericas');
    await this.exigirDisciplinaDoPlano(turma, disciplinaId);
    (await this.repositorio.estadoTrimestre(turma, trimestre)).exigirLancavel(u, justificacao, { mestre: acesso.ehMestre });

    const lancamento = new LancamentoNotas({ regime, trimestre, itens });
    lancamento.validarEscala(escala);
    await this.exigirMatriculasDaTurma(turma, lancamento.matriculas);

    await this.repositorio.emTransaccao(async (uow, eventos) => {
      if (versao && await uow.grelhaAlteradaPorOutro({ turmaId, disciplinaId, trimestre, versao, utilizadorId: u.id })) {
        throw new ConflitoDeVersao('Outra pessoa gravou estas notas depois de as abrir. Recarregue a grelha para ver o que mudou, ou grave por cima.');
      }
      const alteracoes = lancamento.alteracoes(await uow.notasGravadas({ disciplinaId, trimestre, matriculas: lancamento.matriculas }));
      await uow.gravarNotas({ disciplinaId, trimestre, pesosAc: turma.pesos_ac, lancadaPor: u.id, colunas: lancamento.colunas() });
      eventos.registar(new NotasLancadas(u, {
        turmaId, disciplinaId, trimestre, itens: lancamento.itens, alteracoes, pesosAc: turma.pesos_ac,
        accao: acesso.accao('lancar'), justificacao: acesso.justificacao(justificacao),
      }));
      await this.refazerVotos(uow, eventos, u, turma, disciplinaId, alteracoes.map((a) => a.matricula));
    });
    return this.grelha(turma, disciplinaId, trimestre);
  }
}
