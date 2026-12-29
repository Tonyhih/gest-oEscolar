import { randomUUID } from 'node:crypto';
import { naoEncontrado, regra } from '../../dominio/partilhado/erros.js';
import { CasoDeUsoFacturacao } from './CasoDeUsoFacturacao.js';

/**
 * O PDF de uma factura ou nota de crédito, feito pela PJ Facturação. A primeira impressão é o original e as outras são
 * segundas vias, por isso não se guarda cópia aqui.
 */
export class PapelDaFactura extends CasoDeUsoFacturacao {
  /** @param {any} u @param {string} id @param {string[]} [permitidos] os alunos que esta conta vê (portal) */
  async executar(u, id, permitidos) {
    const d = await this.consultas.documento(id, u.escolaId);
    if (!d || (permitidos && !permitidos.includes(d.aluno_id))) throw naoEncontrado('Documento');
    const escola = await this.consultas.escola(u.escolaId);
    if (!this.pjf || escola?.estado !== 'ligada') throw regra('A escola já não está ligada à PJ Facturação. Peça lá a segunda via deste documento.');
    await this.pausar();
    const codigo = `impressao:${randomUUID()}`;
    try {
      return { nome: `${d.numero.replace(/[^\p{L}\p{N}]+/gu, '-')}.pdf`, pdf: await this.pjf.papel(escola.ligacao_id, id, codigo) };
    } catch (erro) {
      if (erro.name === 'FalhaDaFacturacao') throw regra(erro.message);
      throw erro;
    }
  }
}

/** No portal: só com as propinas visíveis e só dos alunos do utilizador. */
export class PapelDaFacturaNoPortal extends PapelDaFactura {
  async executar(u, id) {
    await this.portal.exigirPropinasVisiveis(u);
    return super.executar(u, id, (await this.portal.alunosPermitidos(u)).map((a) => a.id));
  }
}
