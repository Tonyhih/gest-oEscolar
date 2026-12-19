import { CasoDeUsoFinancas } from './CasoDeUsoFinancas.js';
import { CalendarioPropinas } from '../../dominio/financas/index.js';
import { regra } from '../../middleware/erros.js';

/**
 * Gera as propinas de uma rubrica para todos os alunos com matrícula activa no ano (e na classe, se
 * indicada). Pode repetir-se sem duplicar (por exemplo, depois de novas matrículas).
 */
export class GerarPropinas extends CasoDeUsoFinancas {
  async executar(u, { rubricaId }) {
    const r = await this.repositorio.rubrica(rubricaId);
    if (r.tipo !== 'propina') throw regra('Só as propinas se geram por mês; os emolumentos cobram-se a cada aluno.');
    if (!r.activa) throw regra('A rubrica está inactiva.');
    const propinas = new CalendarioPropinas(r.designacao, await this.repositorio.inicioPrimeiroTrimestre(r.ano_lectivo_id))
      .propinas(r);

    return this.repositorio.emTransaccao(async (uow) => {
      const matriculas = await uow.matriculasActivas(r.ano_lectivo_id, r.classe_id);
      let criadas = 0;
      for (const matricula of matriculas) {
        for (const propina of propinas) {
          if (await uow.inserirPropina({ matricula, rubrica: r, propina, utilizadorId: u.id })) criadas += 1;
        }
      }
      await this.auditoria.registar(uow.cliente, u, { entidade: 'escola', entidadeId: u.escolaId, accao: 'gerar_propinas',
        depois: { rubrica: r.nome, criadas } });
      return { alunos: matriculas.length, criadas, jaExistiam: matriculas.length * propinas.length - criadas };
    });
  }
}
