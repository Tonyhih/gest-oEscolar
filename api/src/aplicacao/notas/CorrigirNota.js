import { naoEncontrado } from '../../middleware/erros.js';
import { CorrecaoNota } from '../../dominio/avaliacao/index.js';
import { CasoDeUsoNotas } from './CasoDeUsoNotas.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

/** RF31: correcção de uma nota (normalmente já publicada), com justificação obrigatória e auditoria. */
export class CorrigirNota extends CasoDeUsoNotas {
  async executar(u, { notaId, campo, valor, justificacao }) {
    const n = await this.repositorio.nota(notaId);
    if (!n) throw naoEncontrado('Nota');
    const { turma, regime, escala } = await this.turma(u, await this.repositorio.turmaDaMatricula(n.matricula_id));
    const correcao = new CorrecaoNota({ campo, valor, justificacao });
    correcao.validar(n, regime, escala);

    await this.repositorio.emTransaccao(async (uow, eventos) => {
      let antes;
      let depois = { [campo]: valor };
      if (correcao.tipo === 'exame') {
        const e = await uow.exameParaCorrigir(n.matricula_id, n.disciplina_id);
        if (!e) throw naoEncontrado('Nota de exame');
        antes = { exame: e.nota };
        await uow.corrigirExame(e.id, valor, u.id);
      } else if (correcao.tipo === 'ac') {
        antes = { [campo]: n[campo], mac: n.mac };
        const mac = await uow.corrigirAvaliacaoContinua(notaId, campo, valor, u.id, turma.pesos_ac);
        depois = { [campo]: valor, mac };
      } else {
        antes = { [campo]: n[campo] };
        await uow.corrigirCampo(notaId, campo, valor, u.id);
      }
      eventos.registar(new DadosAlterados(u, {
        entidade: 'nota', entidadeId: notaId, accao: 'corrigir_nota',
        antes: { trimestre: n.trimestre, ...antes }, depois, justificacao,
      }));
      await this.refazerVotos(uow, eventos, u, turma, n.disciplina_id, [n.matricula_id]);
    });
    return {
      id: notaId,
      resultado: await this.repositorio.resultado(n.matricula_id, n.disciplina_id),
      mts: await this.repositorio.mts(n.matricula_id, n.disciplina_id),
    };
  }
}
