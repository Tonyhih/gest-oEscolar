import { Espera } from '../../../dominio/facturacao/index.js';
import { hojeEmAngola } from '../../../util/relogio.js';
import { chaveDeHoje } from './abrirChave.js';

/** Dá para as listas todas de uma escola. */
const RESERVA_SEGUNDOS = 15 * 60;

/**
 * Depois de se repor uma cópia da base, a escola não sabe que números já deu: os que vieram depois da cópia perderam-se, mas a
 * AGT e os clientes têm-nos. Enquanto a emissão está fechada, pergunta à AGT:
 *
 * 1. o último número que conhece de cada série;
 * 2. as facturas desde o dia da cópia. As que não estão aqui guardam-se, para se ligarem ao pagamento quando a secretaria o
 *    registar outra vez com o duplicado na mão.
 *
 * Depois fecha as séries todas, porque algum número pode ter saído sem chegar à AGT. A emissão volta a abrir quando houver séries
 * novas (PedirSeries). Sem resposta da AGT, continua fechada: antes sem factura do que com um número repetido.
 */
export class ConfirmarReposicao {
  #repositorio;
  #ligacoes;
  #meios;
  #pausar;
  #facturasDaEscola;

  /**
   * @param {{ repositorio: import('../../../repositorios/RepositorioReposicoesFiscais.js').RepositorioReposicoesFiscais, ligacoes: Map<string, any>, cofre: any,
   *   gerarChave: () => Promise<any>, pausar: () => Promise<void>,
   *   facturasDaEscola: (escolaId: string, onde: { nif: string, ambiente: string }, facturas: any[]) => Promise<any[]> }} dependencias
   *   facturasDaEscola: tira de uma lista da AGT as de outras escolas com o mesmo NIF
   */
  constructor({ repositorio, ligacoes, cofre, gerarChave, pausar, facturasDaEscola }) {
    this.#repositorio = repositorio;
    this.#ligacoes = ligacoes;
    this.#meios = { cofre, gerarChave };
    this.#pausar = pausar;
    this.#facturasDaEscola = facturasDaEscola;
  }

  /** @param {string} escolaId @returns {Promise<{ confirmada: boolean, avisos: string[] }|null>} null se não havia nada para fazer */
  async executar(escolaId) {
    const { consultas, chaves } = this.#repositorio;
    const reposicao = await consultas.reservar(escolaId, RESERVA_SEGUNDOS);
    if (!reposicao) return null;
    const onde = await this.#repositorio.emTransaccao(async ({ facturacao, reposicoes }) => {
      const { nif, ambiente } = await facturacao.dadosFiscais(escolaId);
      return { nif, ambiente, hoje: hojeEmAngola((await facturacao.agora()).getTime()), series: await reposicoes.seriesAConfirmar(escolaId, { nif, ambiente }) };
    });
    const chave = await chaveDeHoje(chaves, this.#meios, escolaId, onde);
    if (!chave) return this.#adiar(escolaId, reposicao, 'falta a chave da AGT');
    await this.#pausar();
    const r = await this.#perguntar(escolaId, onde, reposicao, chave);
    if (r.falha) return this.#adiar(escolaId, reposicao, r.falha);
    return this.#repositorio.emTransaccao((uow) => this.#fechar(uow, escolaId, onde, reposicao, r));
  }

  async #perguntar(escolaId, { nif, ambiente, hoje, series }, { desde }, chave) {
    const ligacao = this.#ligacoes.get(ambiente);
    if (!ligacao) return { falha: 'não há ligação à AGT' };
    const naAgt = new Map();
    for (const estabelecimento of new Set(series.map((s) => s.estabelecimento))) {
      const r = await ligacao.listarSeries({ nif, estabelecimento, chave });
      if (r.tipo !== 'series') return { falha: motivo(r) };
      for (const s of r.series) naAgt.set(s.codigo, s.ultimo);
    }
    const r = await ligacao.facturasEntre({ nif, de: desde, ate: hoje, chave });
    if (r.tipo !== 'facturas') return { falha: motivo(r) };
    return { naAgt, facturas: await this.#facturasDaEscola(escolaId, { nif, ambiente }, r.facturas) };
  }

  async #fechar({ reposicoes, facturacao }, escolaId, onde, reposicao, { naAgt, facturas }) {
    const series = onde.series.map(({ codigo, ultimo }) => ({ codigo, nosso: ultimo, agt: naAgt.get(codigo) ?? null }));
    if (!(await reposicoes.confirmar(reposicao.id, escolaId, series))) return null;
    const perdidas = new Set(await reposicoes.desconhecidos(escolaId, onde, facturas.map((f) => f.numero)));
    for (const f of facturas) if (perdidas.has(f.numero)) await reposicoes.guardarRecuperado(escolaId, reposicao.id, onde, f);
    await reposicoes.ligarOsRegistados(escolaId, onde);
    await reposicoes.fecharSeries(escolaId, onde);
    await facturacao.comunicacao.respondeu(escolaId, onde);
    return { confirmada: true, avisos: [`a AGT confirmou os últimos números depois da reposição n.º ${reposicao.ordem}: faltam cá ${perdidas.size} documento(s), e pedem-se séries novas`] };
  }

  async #adiar(escolaId, { id, tentativas, ordem }, falha) {
    await this.#repositorio.consultas.adiar(id, escolaId, { segundos: Espera.entrega.depoisDe(tentativas), falha });
    return { confirmada: false, avisos: tentativas === 1 ? [`a emissão continua fechada: a reposição n.º ${ordem} está por confirmar com a AGT (${falha})`] : [] };
  }
}

const motivo = (r) => (r.tipo === 'recusado' ? `a AGT recusou a pergunta (${r.erros.map((e) => e.codigo).join(', ')})` : r.falha);
