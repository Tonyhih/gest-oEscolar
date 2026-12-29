import { camel } from '../../util/sql.js';
import { MotivoDeParagem, PrazoDeFacturacao, SeriesNecessarias } from '../../dominio/facturacao/index.js';
import { hojeEmAngola } from '../../util/relogio.js';
import { CasoDeUsoFacturacao } from './CasoDeUsoFacturacao.js';

/** A partir de quantas horas sem resposta da AGT um documento aparece ao director, e a partir de quantas ele é avisado no início. */
const ATRASO_HORAS = 2;
const ATRASO_GRAVE_HORAS = 12;
/** Quantos se mostram de cada lista. Os totais contam todos. */
const LIMITE = 50;

/**
 * O ecrã do director: o que a AGT rejeitou e está à espera de outro documento, o que ainda não chegou a ela, porque é que os
 * envios pararam, as notas de crédito, os pagamentos por facturar e até quando, e os meses adiantados que já começaram. E também as séries e as que faltam, há quantos
 * dias a AGT não responde, as contingências, as cópias da base repostas e as diferenças que a conferência diária encontrou.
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
    const [reposicao = null] = await c.reposicao(u.escolaId);
    const [conferencia = null] = await c.ultimaConferencia(u.escolaId);
    const hoje = await this.#hoje();
    const { por_facturar_desde: _, ...totais } = await c.totais(u.escolaId, { atraso: ATRASO_HORAS, grave: ATRASO_GRAVE_HORAS });
    return {
      totais: camel(totais),
      rejeitados: rejeitados.map(({ erros, ...d }) => ({ ...camel(d), erros, ...this.explicar(erros) })),
      atrasados: atrasados.map((d) => ({ ...camel(d), grave: d.horas >= ATRASO_GRAVE_HORAS })),
      paragens: paragens.map((p) => ({ ...camel(p), resolve: MotivoDeParagem.de(p.motivo).resolve })),
      comAviso: camel(await c.comAviso(pedido)),
      notasCredito: camel(await c.notasCredito(pedido)),
      porFacturar: (await c.porFacturar(pedido)).map((p) => {
        const prazo = new PrazoDeFacturacao(p.data);
        return { ...camel(p), limite: prazo.limite, foraDoPrazo: prazo.passou(hoje) };
      }),
      adiantamentos: camel(await c.adiantamentos(pedido)),
      comunicacao: await this.#comunicacao(u.escolaId),
      series: camel(await c.series(u.escolaId)),
      pedidosSeries: camel(await c.pedidosDeSeries(u.escolaId)),
      contingencias: camel(await c.contingencias(pedido)),
      reposicao: reposicao && { ...camel(reposicao), porRecuperar: camel(await c.porRecuperar(pedido)) },
      diferencas: camel(await c.diferencas(pedido)),
      conferencia: camel(conferencia),
    };
  }

  /** Se a escola pode emitir, há quantos dias a AGT não responde, e o ano de que já se deviam ter séries. */
  async #comunicacao(escolaId) {
    const dados = await this.consultas.dadosFiscais(escolaId);
    if (!dados) return null;
    const s = await this.consultas.comunicacao.situacao(escolaId, dados);
    const anos = SeriesNecessarias.anos(await this.#hoje());
    return { impedimento: s.impedimento, contingencia: s.contingencia, dias: s.diasSemComunicar, nivel: s.nivel, anoSeguinte: anos[1] ?? null };
  }

  async #hoje() { return hojeEmAngola((await this.consultas.agora()).getTime()); }

  /** Só os números do que não pode esperar, para o início do director. */
  async porResolver(escolaId) {
    if (!(await this.consultas.ligada(escolaId))) return null;
    const { rejeitados, atrasados_graves: atrasados, paragens_da_escola: paragens, diferencas, recusadas, por_facturar: porFacturar, por_facturar_desde: desde, adiantamentos,
      contingencias_por_avisar: contingencias } = await this.acompanhamento
      .totais(escolaId, { atraso: ATRASO_HORAS, grave: ATRASO_GRAVE_HORAS });
    const emissao = await this.#comunicacao(escolaId);
    const { impedimento = null, nivel = null, dias = 0 } = emissao ?? {};
    // Só quando o mais antigo já não pode esperar, e enquanto se puder facturar
    const comPrazo = desde && !impedimento && new PrazoDeFacturacao(desde).chegou(await this.#hoje()) ? porFacturar : 0;
    if (!(rejeitados + atrasados + paragens + diferencas + recusadas + comPrazo + adiantamentos + contingencias) && !impedimento && !nivel) return null;
    return { rejeitados, atrasados, paragens, ...(diferencas ? { diferencas } : {}), ...(recusadas ? { recusadas } : {}), ...(comPrazo ? { porFacturar: comPrazo } : {}),
      ...(adiantamentos ? { adiantamentos } : {}), ...(contingencias ? { contingencias } : {}), ...(impedimento ? { impedimento } : {}),
      ...(nivel ? { diasSemComunicar: dias } : {}) };
  }
}
