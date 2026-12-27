import { camel } from '../../util/sql.js';
import { MotivoDeParagem } from '../../dominio/facturacao/index.js';
import { CasoDeUsoFacturacao } from './CasoDeUsoFacturacao.js';

/** A partir de quantas horas sem resposta da AGT um documento aparece ao director, e a partir de quantas ele é avisado no início. */
const ATRASO_HORAS = 2;
const ATRASO_GRAVE_HORAS = 12;
/** Quantos se mostram de cada lista. Os totais contam todos. */
const LIMITE = 50;

/**
 * O ecrã do director: o que a AGT rejeitou e está à espera de outro documento, o que ainda não chegou a ela, porque é que os
 * envios pararam, as notas de crédito, e os pagamentos que ficaram sem factura.
 *
 * Lê tudo na hora, sem avisos guardados: se o enviador estiver parado, que é quando mais falta faz, o ecrã continua certo.
 */
export class AcompanharFacturas extends CasoDeUsoFacturacao {
  /** @param {any} dependencias mais acompanhamento: ConsultasAcompanhamentoFiscal; explicar: os erros da AGT em palavras do director */
  constructor({ acompanhamento, explicar, ...deps }) {
    super(deps);
    Object.assign(this, { acompanhamento, explicar });
  }

  async executar(u) {
    await this.exigirLigada(this.consultas, u.escolaId);
    const c = this.acompanhamento;
    const pedido = { escolaId: u.escolaId, limite: LIMITE };
    const rejeitados = await c.rejeitados(pedido);
    const atrasados = await c.atrasados({ ...pedido, horas: ATRASO_HORAS });
    const paragens = await c.paragens(u.escolaId);
    return {
      totais: camel(await c.totais(u.escolaId, { atraso: ATRASO_HORAS, grave: ATRASO_GRAVE_HORAS })),
      rejeitados: rejeitados.map(({ erros, ...d }) => ({ ...camel(d), erros, ...this.explicar(erros) })),
      atrasados: atrasados.map((d) => ({ ...camel(d), grave: d.horas >= ATRASO_GRAVE_HORAS })),
      paragens: paragens.map((p) => ({ ...camel(p), resolve: MotivoDeParagem.de(p.motivo).resolve })),
      comAviso: camel(await c.comAviso(pedido)),
      notasCredito: camel(await c.notasCredito(pedido)),
      porFacturar: camel(await c.porFacturar(pedido)),
    };
  }

  /** Só os números do que não pode esperar, para o início do director. */
  async porResolver(escolaId) {
    if (!(await this.consultas.ligada(escolaId))) return null;
    const { rejeitados, atrasados_graves: atrasados, paragens_da_escola: paragens } = await this.acompanhamento.totais(escolaId, { atraso: ATRASO_HORAS, grave: ATRASO_GRAVE_HORAS });
    return rejeitados + atrasados + paragens ? { rejeitados, atrasados, paragens } : null;
  }
}
