import { ErroAplicacao, paraErroAplicacao } from '../../middleware/erros.js';
import { CasoDeUsoNotas } from './CasoDeUsoNotas.js';
import { PublicarTrimestre } from './PublicarTrimestre.js';

/**
 * A direcção pedagógica publica o trimestre de várias turmas de uma vez (análise do painel do director, A1).
 * Cada turma é publicada como no botão da pauta (PublicarTrimestre): as mesmas regras (todas as notas
 * lançadas), a sua própria transacção, a auditoria e o aviso às famílias. Uma turma que não se pode
 * publicar não impede as outras: volta na lista das que falharam, com o motivo.
 */
export class PublicarVariasTurmas extends CasoDeUsoNotas {
  async executar(u, { turmas, trimestre }) {
    const publicar = new PublicarTrimestre({ repositorio: this.repositorio, turmas: this.turmas, auditoria: this.auditoria, avisos: this.avisos });
    const publicadas = [];
    const falhadas = [];
    for (const turmaId of [...new Set(turmas)]) {
      try {
        await publicar.executar(u, { turmaId, trimestre });
        publicadas.push(turmaId);
      } catch (erro) {
        const e = paraErroAplicacao(erro); // os erros do domínio (por exemplo, já publicado) contam como recusa
        if (!(e instanceof ErroAplicacao) || e.estado >= 500) throw erro;
        falhadas.push({ turma: turmaId, motivo: e.message });
      }
    }
    return { trimestre, publicadas, falhadas };
  }
}
