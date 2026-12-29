import { Espera, Serie, SeriesNecessarias } from '../../../dominio/facturacao/index.js';
import { hojeEmAngola } from '../../../util/relogio.js';
import { chaveDeHoje, chaveTrocada } from './abrirChave.js';

/** Mais do que a ligação à AGT pode demorar. */
const RESERVA_SEGUNDOS = 120;
/** A uma recusa só alguém pode responder (o código do estabelecimento, a adesão…): volta-se a tentar no dia seguinte, ou quando o director mandar. */
const DEPOIS_DE_RECUSADO = 24 * 60 * 60;
const POR_VEZ = 20;

const nomeDoUso = (p) => `${p.tipo} de ${p.ano}${p.contingencia ? ', de contingência' : p.recuperacao ? ', para facturas em papel' : ''}`;

/**
 * Trata das séries de uma escola: fecha as dos anos que já passaram, vê as que faltam (SeriesNecessarias) e pede-as à AGT.
 * As primeiras pede-as o director (PedirPrimeirasSeries); daí em diante é tudo sozinho, incluindo as do ano novo.
 *
 * O que se pediu, quando e o que a AGT respondeu fica em fiscal_pedidos_series e na própria série: não há um utilizador a quem o
 * pôr na auditoria.
 *
 * Um pedido sem resposta repete-se igual. Se a AGT o tinha recebido e der outra série, a primeira fica por usar, sem mal nenhum.
 */
export class PedirSeries {
  #repositorio;
  #ligacoes;
  #meios;
  #pausar;

  /**
   * @param {{ repositorio: import('../../../repositorios/RepositorioSeriesFiscais.js').RepositorioSeriesFiscais, ligacoes: Map<string, any>, cofre: any,
   *   gerarChave: () => Promise<any>, pausar: () => Promise<void> }} dependencias pausar: devolve a ligação à base enquanto se espera pela AGT
   */
  constructor({ repositorio, ligacoes, cofre, gerarChave, pausar }) {
    this.#repositorio = repositorio;
    this.#ligacoes = ligacoes;
    this.#meios = { cofre, gerarChave };
    this.#pausar = pausar;
  }

  /** @param {string} escolaId @returns {Promise<{ concedidas: string[], avisos: string[] }>} concedidas: os códigos das séries novas */
  async executar(escolaId) {
    const concedidas = [];
    const avisos = [];
    const dados = await this.#repositorio.emTransaccao((uow) => this.#conferir(uow, escolaId));
    if (!dados) return { concedidas, avisos };
    for (let i = 0; i < POR_VEZ; i++) {
      const pedido = await this.#repositorio.consultas.reservar(escolaId, RESERVA_SEGUNDOS);
      if (!pedido) break;
      const r = await this.#pedir(escolaId, pedido);
      if (r.codigo) concedidas.push(r.codigo);
      if (r.aviso) avisos.push(r.aviso);
      if (r.semResposta) break; // a AGT está em baixo: não se insiste com os outros
    }
    if (await this.#repositorio.emTransaccao(({ reposicoes }) => reposicoes.terminar(escolaId, dados))) avisos.push('a emissão voltou a abrir: já há séries novas');
    return { concedidas, avisos };
  }

  /** O que falta pedir fica escrito, e o que já não é preciso sai. @returns {Promise<{ nif: string, ambiente: string, ano: number }|null>} */
  async #conferir({ series, facturacao, reposicoes }, escolaId) {
    // Um de cada vez, para dois processos não pedirem a mesma
    const dados = await facturacao.dadosFiscais(escolaId, { bloquear: true });
    if (!dados || !(await facturacao.ligada(escolaId))) return null;
    const hoje = hojeEmAngola((await facturacao.agora()).getTime());
    const ano = Number(hoje.slice(0, 4));
    const { nif, ambiente } = dados;
    await series.fecharAnteriores(escolaId, ano);
    // Enquanto a AGT não disser os últimos números, as séries de antes da cópia não contam nem se pedem outras
    if (await reposicoes.porConfirmarNaEscola(escolaId)) return null;
    // Os pedidos antes das séries: um que outro processo esteja a acabar já traz a dele quando a seguir se vêem quais há
    const pendentes = await series.pendentes(escolaId);
    const emFalta = SeriesNecessarias.emFalta({ hoje, estabelecimentos: await series.estabelecimentos(escolaId), series: (await series.abertas(escolaId, { nif, ambiente })).map((l) => Serie.daLinha(l)) });
    const precisas = new Set(emFalta.map((u) => SeriesNecessarias.chave(u)));
    const aMais = pendentes.filter((p) => p.nif !== nif || p.ambiente !== ambiente || !precisas.has(SeriesNecessarias.chave(p)));
    if (aMais.length) await series.desistir(aMais.map((p) => p.id), escolaId);
    for (const uso of emFalta) await series.pedir(escolaId, { ...uso, nif, ambiente });
    return { nif, ambiente, ano };
  }

  async #pedir(escolaId, pedido) {
    const { chaves, consultas } = this.#repositorio;
    const chave = await chaveDeHoje(chaves, this.#meios, escolaId, pedido);
    const ligacao = this.#ligacoes.get(pedido.ambiente);
    if (!chave || !ligacao || !pedido.estabelecimento) {
      await consultas.adiar(pedido.id, escolaId, { segundos: Espera.entrega.depoisDe(20), falha: chave ? 'Falta o código do estabelecimento, ou a ligação à AGT.' : 'Falta a chave da AGT.' });
      return {};
    }
    await this.#pausar();
    const r = await ligacao.pedirSerie({ submissao: pedido.submissao, nif: pedido.nif, ano: pedido.ano, tipo: pedido.tipo, estabelecimento: pedido.estabelecimento,
      // A AGT só distingue normal e contingência, e o papel é um dos casos de contingência da lei
      contingencia: pedido.contingencia || pedido.recuperacao, chave });
    if (r.tipo === 'recusado' && await chaveTrocada(chaves, chave, escolaId, pedido)) {
      await consultas.adiar(pedido.id, escolaId, { segundos: Espera.entrega.depoisDe(1), falha: 'A escola trocou a chave antes de o pedido seguir.' });
      return {};
    }
    return this.#repositorio.emTransaccao((uow) => this.#registar(uow, escolaId, pedido, r));
  }

  async #registar({ series, facturacao }, escolaId, pedido, r) {
    if (r.tipo === 'sem_resposta') {
      await series.adiar(pedido.id, escolaId, { segundos: Espera.entrega.depoisDe(pedido.tentativas), falha: r.falha });
      return { semResposta: true };
    }
    await facturacao.comunicacao.respondeu(escolaId, pedido);
    if (!(await series.porAcabar(pedido.id, escolaId, pedido.submissao))) return {};
    if (r.tipo === 'recusado') {
      await series.recusar(pedido.id, escolaId, { segundos: DEPOIS_DE_RECUSADO, erros: r.erros.map(({ codigo, descricao }) => ({ codigo, descricao })) });
      return { aviso: `a AGT recusou a série de ${nomeDoUso(pedido)} (${r.erros.map((e) => e.codigo).join(', ')})` };
    }
    const { codigo, primeiro, ultimo, resposta } = r;
    const serie = new Serie({ ...pedido, codigo, primeiro, ultimo });
    const criada = await facturacao.registarSerie(escolaId, { ...serie.paraLinha(), nif: pedido.nif, ambiente: pedido.ambiente, resposta_agt: resposta }, null);
    if (!criada) {
      await series.recusar(pedido.id, escolaId, { segundos: DEPOIS_DE_RECUSADO, erros: [{ codigo: '-', descricao: `A AGT deu uma série que já existe: ${codigo}.` }] });
      return { aviso: `a AGT deu uma série que já existe (${codigo})` };
    }
    await series.conceder(pedido.id, escolaId, criada.id);
    return { codigo };
  }
}
