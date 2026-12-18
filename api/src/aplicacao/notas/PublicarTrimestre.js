import { regra } from '../../middleware/erros.js';
import { CasoDeUsoNotas } from './CasoDeUsoNotas.js';

/** RF30: o director de turma (ou a direcção pedagógica) publica as notas do trimestre e avisa as famílias. */
export class PublicarTrimestre extends CasoDeUsoNotas {
  async executar(u, { turmaId, trimestre }) {
    const { turma, regime, acesso } = await this.turma(u, turmaId);
    acesso.exigirPublicacao(turma);
    regime.exigirNotasTrimestrais();
    (await this.repositorio.estadoTrimestre(turma, trimestre)).exigirPublicavel();

    // Faltam notas? Cada aluno activo tem de ter MT em todas as disciplinas (ou a descritiva, na Iniciação)
    const emFalta = regime.avaliacaoDescritiva
      ? await this.repositorio.descritivasEmFalta(turmaId, trimestre)
      : await this.repositorio.notasEmFalta(turma, trimestre);
    if (emFalta > 0) throw regra(`Faltam ${emFalta} notas por lançar neste trimestre.`);

    await this.repositorio.emTransaccao(async (uow) => {
      await uow.registarPublicacao(turmaId, trimestre, u.id);
      await this.auditoria.registar(uow.cliente, u, { entidade: 'nota', entidadeId: turmaId, accao: 'publicar', depois: { trimestre } });
      await this.avisos.notasPublicadas(uow.cliente, u.escolaId, turmaId, trimestre);
    });
    return { turma: turmaId, trimestre, publicado: true };
  }
}
