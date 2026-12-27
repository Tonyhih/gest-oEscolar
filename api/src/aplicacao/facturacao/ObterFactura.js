import { naoEncontrado } from '../../dominio/partilhado/erros.js';
import { DocumentoFiscal } from '../../dominio/facturacao/index.js';
import { CasoDeUsoFacturacao } from './CasoDeUsoFacturacao.js';

/** Uma factura com as linhas e o que ainda se pode devolver de cada uma, para o director lhe passar uma nota de crédito. */
export class ObterFactura extends CasoDeUsoFacturacao {
  /** @param {any} dependencias mais documentos e integridade: as consultas de cada um */
  constructor({ documentos, integridade, ...deps }) {
    super(deps);
    Object.assign(this, { documentos, integridade });
  }

  async executar(u, id) {
    await this.exigirLigada(this.consultas, u.escolaId);
    const ler = async (documentoId) => DocumentoFiscal.daLinha(await this.integridade.documento(documentoId, u.escolaId));
    if (!(await this.integridade.documento(id, u.escolaId))) throw naoEncontrado('Factura');
    const factura = await ler(id);
    const notas = [];
    for (const n of await this.documentos.notasDaFactura(id, u.escolaId)) notas.push(await ler(n.id));
    const porDevolver = factura.porDevolver(notas);
    return {
      id, numero: factura.numero, tipo: factura.tipo.codigo, data: factura.data, estado: factura.estado.valor, total: factura.totais.total.kwanzas,
      cliente: { nome: factura.cliente.nome, nif: factura.cliente.nif },
      linhas: factura.linhas.map((l, i) => ({ ordem: i + 1, descricao: l.descricao, total: l.totais.total.kwanzas, porDevolver: porDevolver[i].kwanzas })),
    };
  }
}
