import { regra } from '../../middleware/erros.js';
import { CasoDeUsoNotas } from './CasoDeUsoNotas.js';
import { TrimestrePublicado } from '../../dominio/partilhado/eventos.js';

/**
 * RF30: o director de turma (ou a direcção pedagógica) publica as notas do trimestre. As famílias são avisadas pelo
 * observador dos avisos (F4.3), que reage ao TrimestrePublicado na mesma transacção.
 */
export class PublicarTrimestre extends CasoDeUsoNotas {
  async executar(u, { turmaId, trimestre }) {
    const { turma, regime, acesso } = await this.turma(u, turmaId);
    acesso.exigirPublicacao(turma);
    this.exigirDoRegime(regime, 'notasTrimestrais');
    (await this.repositorio.estadoTrimestre(turma, trimestre)).exigirPublicavel();

    // Faltam notas? Cada aluno activo tem de ter MT em todas as disciplinas (ou a descritiva, na Iniciação)
    const emFalta = regime.avaliacaoDescritiva
      ? await this.repositorio.descritivasEmFalta(turmaId, trimestre)
      : await this.repositorio.notasEmFalta(turma, trimestre);
    if (emFalta > 0) throw regra(`Faltam ${emFalta} notas por lançar neste trimestre.`);

    await this.repositorio.emTransaccao(async (uow, eventos) => {
      await uow.registarPublicacao(turmaId, trimestre, u.id);
      eventos.registar(new TrimestrePublicado(u, { turmaId, trimestre }));
    });
    return { turma: turmaId, trimestre, publicado: true };
  }
}
