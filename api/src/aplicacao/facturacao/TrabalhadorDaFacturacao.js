import { createHash } from 'node:crypto';
import { EsperaDoPedido, PedidoDeFactura, ehFactura, porDecidir, vale } from '../../dominio/facturacao/index.js';
import { hojeEmAngola } from '../../util/relogio.js';
import { AindaNao } from './AindaNao.js';

const HORA_MS = 60 * 60 * 1000;
/** Quantos pedidos se fazem de uma escola antes de passar à seguinte. */
const DE_CADA_VEZ = 50;
const ontem = (hoje) => new Date(Date.parse(hoje) - 24 * HORA_MS).toISOString().slice(0, 10);

/**
 * Leva à PJ Facturação os pedidos guardados e traz de lá o que mudou. Pode cair a meio ou correr duas vezes ao mesmo
 * tempo: cada pedido tem um código que dá sempre a mesma factura, e o que se traz é o estado de agora.
 *
 * Nunca segura uma ligação à base enquanto espera pela rede: cada passo usa a sua.
 */
export class TrabalhadorDaFacturacao {
  #pjf;
  #naEscola;
  #geral;
  #agora;
  #registo;

  /**
   * @param {{ pjf: import('../../infra/facturacao/index.js').ClientePJFacturacao,
   *   naEscola: <T>(escolaId: string, fn: (consultas: import('../../repositorios/RepositorioFacturacao.js').ConsultasFacturacao) => Promise<T>) => Promise<T>,
   *   geral: <T>(fn: (consultas: import('../../repositorios/RepositorioFacturacao.js').ConsultasFacturacao) => Promise<T>) => Promise<T>,
   *   agora?: () => Date, registo?: { error: Function } }} dependencias naEscola: em transacção, só com o que é dela; geral: em todas
   */
  constructor({ pjf, naEscola, geral, agora = () => new Date(), registo = console }) {
    this.#pjf = pjf;
    this.#naEscola = naEscola;
    this.#geral = geral;
    this.#agora = agora;
    this.#registo = registo;
  }

  /**
   * Trata do que já é altura de tratar em todas as escolas ligadas.
   * @param {{ avisadas?: Set<string> }} [opcoes] as ligações de que a PJ Facturação avisou que há novidades
   * @returns {Promise<Date|null>} quando é preciso voltar; null se nenhuma escola está ligada
   */
  async correr({ avisadas = new Set() } = {}) {
    for (const e of await this.#geral((c) => c.porTratar())) {
      const perguntar = avisadas.has(e.ligacao_id) || !e.lida_em || this.#agora().getTime() - new Date(e.lida_em).getTime() >= HORA_MS;
      if (!perguntar && !(e.proxima_em && new Date(e.proxima_em) <= this.#agora())) continue;
      try { await this.daEscola(e.escola_id, { perguntar }); } catch (erro) { this.#registo.error(`Facturação da escola ${e.escola_id}:`, erro); }
    }
    const horas = (await this.#geral((c) => c.porTratar())).flatMap((e) => [e.proxima_em && new Date(e.proxima_em).getTime(), e.lida_em ? new Date(e.lida_em).getTime() + HORA_MS : this.#agora().getTime() + HORA_MS]).filter(Boolean);
    return horas.length ? new Date(Math.min(...horas)) : null;
  }

  /** Uma escola: as rubricas, os pedidos e, se for para perguntar, as novidades e a conferência de ontem. */
  async daEscola(escolaId, { perguntar = false } = {}) {
    const escola = await this.#naEscola(escolaId, (c) => c.escola(escolaId));
    if (!escola?.activa || escola.estado !== 'ligada') return;
    try {
      if (perguntar) await this.#situacao(escola);
      await this.#rubricas(escola);
      if (perguntar) await this.#novidades(escola);
      for (let n = 0; n < DE_CADA_VEZ && await this.#pedidoSeguinte(escolaId); n += 1);
      if (perguntar) await this.#conferir(escola);
      if (escola.falha) await this.#naEscola(escolaId, (c) => c.guardarFalha(escolaId, null));
    } catch (erro) { await this.#parou(escolaId, erro); }
  }

  /** A PJ Facturação não respondeu ou não aceita esta escola: espera tudo. O que não for dela é um erro nosso, e sobe. */
  async #parou(escolaId, erro) {
    if (erro?.name !== 'FalhaDaFacturacao') {
      await this.#naEscola(escolaId, (c) => c.adiarTodos(escolaId, this.#daquiA(EsperaDoPedido.depoisDe(Infinity))));
      throw erro;
    }
    await this.#naEscola(escolaId, async (c) => {
      if (erro.desligada) { await c.desligar(escolaId, 'cortada'); return; }
      await c.guardarFalha(escolaId, erro.message);
    });
  }

  #daquiA(ms) { return new Date(this.#agora().getTime() + ms); }

  // -------------------------------------------------- O que a escola vende e o estado da empresa

  async #situacao({ escola_id: escolaId, ligacao_id: ligacao, estabelecimento_id: escolhido }) {
    const e = await this.#pjf.estado(ligacao);
    await this.#naEscola(escolaId, async (c) => {
      await c.guardarSituacao(escolaId, { empresa: e.empresa.nome, situacao: { podeFacturar: e.podeFacturar, emFalta: e.emFalta, rubricasSemIva: e.rubricasSemIva, ensaio: e.ensaio } });
      if (!escolhido && e.estabelecimentos.length === 1) await c.escolherEstabelecimento(escolaId, e.estabelecimentos[0]);
    });
  }

  /** Manda a lista só quando muda: é lá que o responsável escolhe o IVA de cada uma. */
  async #rubricas({ escola_id: escolaId, ligacao_id: ligacao, rubricas_resumo: antes }) {
    const lista = PedidoDeFactura.rubricas(await this.#naEscola(escolaId, (c) => c.rubricas(escolaId)));
    const resumo = createHash('sha256').update(JSON.stringify(lista)).digest('hex');
    if (resumo === antes || (!antes && !lista.length)) return;
    await this.#pjf.mandarRubricas(ligacao, lista);
    await this.#naEscola(escolaId, (c) => c.guardarRubricas(escolaId, resumo));
  }

  // -------------------------------------------------- Pedidos

  /** @returns {Promise<boolean>} false se não há mais nenhum que já seja altura de fazer */
  async #pedidoSeguinte(escolaId) {
    const { escola, pedido } = await this.#naEscola(escolaId, async (c) => {
      const e = await c.escola(escolaId);
      const agora = this.#agora();
      return { escola: e, pedido: e.activa && e.estado === 'ligada'
        ? await c.reservar(escolaId, { agora, ate: this.#daquiA(EsperaDoPedido.RESERVA_MS), comFacturas: Boolean(e.estabelecimento_id) }) : null };
    });
    if (!pedido) return false;
    try {
      const documentos = await (pedido.tipo === 'factura' ? this.#facturar(escola, pedido) : this.#anular(escola, pedido));
      await this.#naEscola(escolaId, async (c) => {
        await c.guardarDocumentos(escolaId, pedido.pagamento_id, documentos);
        await c.terminar(pedido.id);
      });
    } catch (erro) {
      const daLigacao = erro.name === 'FalhaDaFacturacao' && !erro.doPedido;
      const espera = EsperaDoPedido.depoisDe(pedido.tentativas, { porAlguem: !daLigacao });
      await this.#naEscola(escolaId, async (c) => {
        const conhecida = ['FalhaDaFacturacao', 'AindaNao'].includes(erro.name);
        await c.falhou(pedido.id, { proxima: this.#daquiA(espera), falha: conhecida ? erro.message : 'O PJschool não conseguiu fazer este pedido. Avise o apoio do PJschool.', codigo: erro.codigo ?? 'ERRO' });
        if (daLigacao) await c.adiarTodos(escolaId, this.#daquiA(espera));
      });
      if (daLigacao || !['FalhaDaFacturacao', 'AindaNao'].includes(erro.name)) throw erro;
    }
    return true;
  }

  async #facturar({ ligacao_id: ligacao, estabelecimento_id: estabelecimento }, pedido) {
    const codigo = PedidoDeFactura.codigo(pedido.pagamento_id);
    const conteudo = pedido.conteudo.estabelecimento ? pedido.conteudo : { ...pedido.conteudo, estabelecimento };
    if (conteudo !== pedido.conteudo) await this.#naEscola(pedido.escola_id, (c) => c.guardarConteudo(pedido.id, conteudo));
    return this.#pjf.facturar(ligacao, { codigo, ...conteudo });
  }

  /**
   * Primeiro pergunta o que nasceu do pagamento: o pedido de factura pode ter chegado sem nós o sabermos. Depois pede a nota
   * de crédito de cada factura que ainda valha. Uma por que a AGT ainda não respondeu tem de esperar.
   */
  async #anular({ ligacao_id: ligacao }, { escola_id: escolaId, pagamento_id: pagamentoId, conteudo: { motivo, registadoPor } }) {
    const codigo = PedidoDeFactura.codigo(pagamentoId);
    const documentos = await this.#pjf.pedido(ligacao, codigo);
    const nossos = await this.#naEscola(escolaId, (c) => c.documentosDoPagamento(pagamentoId, escolaId));
    if (documentos === null) {
      const perdida = nossos.find((d) => ehFactura(d) && vale(d));
      if (perdida) throw new AindaNao(`A ${perdida.numero} foi passada por outra empresa. Anule-a na PJ Facturação dessa empresa.`, 'OUTRA_EMPRESA');
      return [];
    }
    await this.#naEscola(escolaId, (c) => c.guardarDocumentos(escolaId, pagamentoId, documentos));
    const porCorrigir = documentos.filter((d) => ehFactura(d) && d.estado === 'aceite');
    for (const d of porCorrigir) await this.#pjf.creditar(ligacao, d.id, { codigo: PedidoDeFactura.codigoDaAnulacao(d.id), motivo, registadoPor });
    const espera = documentos.find((d) => ehFactura(d) && porDecidir(d));
    if (espera) throw new AindaNao(`A ${espera.numero} ainda espera pela resposta da AGT. A nota de crédito sai depois dela.`, 'DOCUMENTO_POR_DECIDIR');
    return porCorrigir.length ? await this.#pjf.pedido(ligacao, codigo) ?? [] : documentos;
  }

  // -------------------------------------------------- O que mudou lá

  async #novidades({ escola_id: escolaId, ligacao_id: ligacao, lida_ate: lidaAte }) {
    let depois = lidaAte;
    for (let ha = true; ha;) {
      const pagina = await this.#pjf.novidades(ligacao, depois);
      for (const codigo of new Set(pagina.itens.map((i) => i.codigo))) await this.#actualizar(escolaId, ligacao, codigo);
      ha = pagina.ha && pagina.depois !== depois;
      depois = pagina.depois;
      await this.#naEscola(escolaId, (c) => c.guardarLeitura(escolaId, depois, this.#agora()));
    }
  }

  /** Traz os documentos de um pagamento, com o estado de agora. Um código que não seja de um pagamento nosso não interessa. */
  async #actualizar(escolaId, ligacao, codigo) {
    const pagamentoId = PedidoDeFactura.pagamentoDoCodigo(codigo);
    if (!pagamentoId || await this.#naEscola(escolaId, (c) => c.anulado(pagamentoId, escolaId)) === null) return;
    const documentos = await this.#pjf.pedido(ligacao, codigo) ?? [];
    await this.#naEscola(escolaId, async (c) => {
      await c.guardarDocumentos(escolaId, pagamentoId, documentos);
      if (!(await c.anulado(pagamentoId, escolaId))) return;
      await c.apressarAnulacao(escolaId, pagamentoId, this.#agora());
      // Uma factura que apareceu depois: a que substituiu uma recusada, por exemplo
      const corrigidas = new Set(documentos.filter((d) => d.tipo === 'NC').map((d) => d.factura)); // uma nota recusada resolve-se lá
      if (documentos.some((d) => ehFactura(d) && vale(d) && !corrigidas.has(d.id))) await c.reabrirAnulacao(escolaId, pagamentoId, this.#agora());
    });
  }

  /** Uma vez por dia, compara os documentos de ontem com os de lá, e vai buscar os que faltarem. */
  async #conferir({ escola_id: escolaId, ligacao_id: ligacao, conferencia }) {
    const dia = ontem(hojeEmAngola(this.#agora().getTime()));
    if (conferencia?.dia === dia) return;
    const la = [];
    for (let depois = null, ha = true; ha;) {
      const pagina = await this.#pjf.conferencia(ligacao, dia, depois);
      la.push(...pagina.itens);
      depois = pagina.depois ?? null;
      ha = Boolean(depois) && pagina.itens.length > 0;
    }
    const ca = async () => new Map((await this.#naEscola(escolaId, (c) => c.documentosDoDia(escolaId, dia))).map((d) => [d.id, d]));
    const igual = (d, nosso) => nosso && nosso.numero === d.numero && nosso.estado === d.estado && Number(nosso.total) === Number(d.total);
    const antes = await ca();
    for (const codigo of new Set(la.filter((d) => !igual(d, antes.get(d.id))).map((d) => d.codigo))) await this.#actualizar(escolaId, ligacao, codigo);
    const agora = await ca();
    const deLa = new Set(la.map((d) => d.id));
    const emFalta = [...la.filter((d) => !agora.has(d.id)), ...[...agora.values()].filter((d) => !deLa.has(d.id))].map((d) => d.numero);
    await this.#naEscola(escolaId, (c) => c.guardarConferencia(escolaId, { dia, documentos: la.length, emFalta: emFalta.slice(0, 20) }));
  }
}
