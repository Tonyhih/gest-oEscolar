import { DadosAlterados } from '../../dominio/partilhado/eventos.js';
import { conflito, naoEncontrado, regra } from '../../dominio/partilhado/erros.js';
import { ClienteFiscal, DadosFiscais, DocumentoFiscal, FacturaDeOrigem, FacturaDoPagamento, Nif } from '../../dominio/facturacao/index.js';
import { Dinheiro } from '../../dominio/partilhado/Dinheiro.js';
import { hojeEmAngola } from '../../util/relogio.js';
import { EmissaoFiscal } from './EmissaoFiscal.js';

const FR = 'FR';

/**
 * A factura-recibo de cada pagamento. Não é um caso de uso: trabalha dentro da transacção de quem regista o pagamento (as
 * finanças), para ficarem gravados os dois ou nenhum. Desfazê-la é com a CorreccaoDeDocumentos.
 *
 * Só factura a escola com o módulo ligado e com alguma série da AGT. Desligado, ou enquanto a escola ainda prepara os dados
 * e não tem série, o pagamento regista-se sem factura, como sempre. A partir da primeira série não há pagamento sem
 * factura: se faltar alguma coisa, o pagamento é recusado e diz o quê. A excepção são os que têm multa por atraso ou um mês
 * adiantado: registam-se sem factura, com o motivo guardado, até se saber como se facturam (FacturaDoPagamento). O mesmo
 * acontece enquanto a emissão da escola estiver parada (SituacaoDaEmissao): uma factura alterada, uma cópia da base reposta por
 * confirmar, ou mais de 60 dias sem a AGT responder.
 *
 * Um pagamento pode trazer a factura que já se entregou ao cliente: uma em papel, passada durante uma avaria, ou uma que se
 * perdeu ao repor uma cópia da base. A que a AGT já tem só se liga ao pagamento; as outras registam-se numa série própria.
 */
export class FacturacaoDosPagamentos {
  #leitura;
  #naTransaccao;

  /**
   * @param {{ leitura: { facturacao: any, documentos: any }, naTransaccao: (cliente: any) => { facturacao: any, documentos: any, fecho: any } }} dependencias
   *   as consultas da facturação (séries e dados fiscais) e dos documentos, fora e dentro da transacção do pagamento
   */
  constructor({ leitura, naTransaccao }) {
    this.#leitura = leitura;
    this.#naTransaccao = naTransaccao;
  }

  /** O que o ecrã do pagamento precisa de saber para facturar a este aluno; null se a escola não factura pelo PJschool. */
  async situacao(escolaId, alunoId) {
    const { facturacao, documentos } = this.#leitura;
    if (!(await documentos.escolaQueFactura(escolaId))) return null;
    const dados = await facturacao.dadosFiscais(escolaId);
    const cliente = await documentos.clienteDoAluno(alunoId, escolaId);
    const emissao = dados && await facturacao.comunicacao.situacao(escolaId, dados);
    return {
      estabelecimentos: dados ? await documentos.estabelecimentosParaFacturar(escolaId, { ...dados, ano: await this.#ano(facturacao) }) : [],
      cliente: { nome: cliente.nome, nif: cliente.nif, aceitaNif: cliente.encarregado_id !== null },
      semValorFiscal: dados?.ambiente !== 'producao',
      ...(emissao?.impedimento ? { emissaoParada: true, impedimento: emissao.impedimento } : emissao?.contingencia ? { contingencia: true } : {}),
      // Só aparecem quando servem para alguma coisa
      ...(dados && await documentos.temSerieParaPapel(escolaId, { ...dados, ano: await this.#ano(facturacao) }) ? { aceitaPapel: true } : {}),
      ...(await documentos.jaSeRepos(escolaId) ? { aceitaDuplicado: true } : {}),
    };
  }

  /**
   * Confirma tudo o que a factura precisa, antes de o pagamento se gravar. Os bloqueios que faz (dados fiscais, estabelecimento
   * e rubricas) têm de vir antes do da escola, que dá o número do recibo: é a ordem em que os ecrãs do director os pedem, e
   * ao contrário os dois podiam travar-se.
   * @param {any} cliente o da transacção do pagamento
   * @param {{ id: string, escolaId: string }} u
   * @param {{ pagamento: import('../../dominio/financas/index.js').Pagamento, alunoId: string, estabelecimentoId?: string, nifCliente?: string,
   *   facturaAnterior?: { origem: string, serie?: string, numero: string, data: string } }} pedido facturaAnterior: a que o cliente já tem
   * @returns {Promise<null | ((eventos: any) => Promise<any>)>} null se a escola não factura; senão, a função que emite
   *   a factura-recibo (ou guarda porque ficou por facturar), a chamar depois de o pagamento ter id
   */
  async preparar(cliente, u, { pagamento, alunoId, estabelecimentoId, nifCliente, facturaAnterior }) {
    const { facturacao, documentos, fecho, reposicoes } = this.#naTransaccao(cliente);
    const escola = await documentos.escolaQueFactura(u.escolaId);
    if (!escola) {
      if (facturaAnterior) throw regra('Esta escola ainda não factura pelo PJschool: registe o pagamento sem indicar a factura.');
      return null;
    }
    const origem = facturaAnterior ? await this.#origem(documentos, u.escolaId, facturaAnterior) : null;

    const rubricas = await documentos.rubricasDasCobrancas(pagamento.itens.map((i) => i.cobranca.id), u.escolaId);
    const aQuem = await documentos.clienteDoAluno(alunoId, u.escolaId);
    const nif = this.#nif(aQuem, nifCliente);
    const motivos = FacturaDoPagamento.motivosSemFactura(pagamento, rubricas);
    const actuais = await facturacao.dadosFiscais(u.escolaId);
    if (origem && !origem.papel) {
      const ligar = actuais && await this.#ligarRecuperada(reposicoes, u, { dados: actuais, origem, pagamento, alunoId });
      if (ligar) return ligar;
    }
    const impedimento = actuais && (await facturacao.comunicacao.situacao(u.escolaId, actuais)).impedimento;
    if (impedimento) motivos.push(impedimento);
    if (motivos.length) {
      // Bloqueia já o estabelecimento, pela mesma razão
      if (estabelecimentoId && !(await facturacao.estabelecimento(estabelecimentoId, u.escolaId))) throw naoEncontrado('Estabelecimento');
      return (eventos) => this.#deixarPorFacturar(documentos, eventos, u, { pagamento, alunoId, motivos, estabelecimentoId, nif, origem });
    }

    const emissao = new EmissaoFiscal({ facturacao, documentos, fecho });
    const dados = await emissao.dados(u.escolaId);
    const fiscais = DadosFiscais.daLinha(dados);
    fiscais.exigirProntos();
    if (fiscais.modo !== 'factura_recibo') {
      throw regra('A escola escolheu factura todos os meses e recibo quando se paga, e o PJschool ainda só emite facturas-recibo.');
    }
    const ano = await this.#ano(facturacao);
    const estabelecimento = this.#escolher(await documentos.estabelecimentosParaFacturar(u.escolaId, { ...dados, ano }, { fixar: true }), estabelecimentoId, ano);
    await emissao.exigirChave(u.escolaId, dados);
    if (origem && !(await documentos.temSerieParaPapel(u.escolaId, { ...dados, ano, estabelecimentoId: estabelecimento.id }))) {
      throw regra('Ainda não há uma série da AGT para as facturas que já existiam em papel. O director pede-a em Pagamentos › Facturas.');
    }
    const linhas = FacturaDoPagamento.linhas(pagamento, rubricas, { regimeIva: fiscais.regimeIva, provincia: escola.provincia });

    return async (eventos) => {
      const { documento, momento } = await emissao.emitir(u, { tipo: FR, estabelecimentoId: estabelecimento.id, dados, pagamentoId: pagamento.id, recuperacao: origem !== null },
        ({ serie, data, escola: emissor }) => FacturaDoPagamento.conferir(pagamento, DocumentoFiscal.emitirFactura({ tipo: FR, serie, data, escola: emissor, linhas, origem,
          cliente: new ClienteFiscal({ nome: aQuem.nome, morada: aQuem.morada, nif }) })));
      await documentos.marcarRubricasFacturadas([...new Set(rubricas.map((r) => r.id))], u.escolaId, momento);
      if (nif && !aQuem.nif) await documentos.guardarNifDoCliente(u.escolaId, { encarregadoId: aQuem.encarregado_id, nif, nome: documento.cliente.nome }, u.id);
      eventos.registar(new DadosAlterados(u, { entidade: 'aluno', entidadeId: alunoId, accao: 'emitir_factura_recibo',
        depois: { factura: documento.numero, ...(origem ? { regista: String(origem) } : {}), ...(documento.contingencia ? { contingencia: true } : {}), recibo: pagamento.numeroTexto, total: documento.totais.total.kwanzas,
          iva: documento.totais.imposto.kwanzas, ambiente: dados.ambiente } }));
      return documento.numero;
    };
  }

  async #deixarPorFacturar(documentos, eventos, u, { pagamento, alunoId, motivos, estabelecimentoId = null, nif, origem }) {
    await documentos.guardarPorFacturar(u.escolaId, { pagamentoId: pagamento.id, motivos, estabelecimentoId, nif, origem });
    eventos.registar(new DadosAlterados(u, { entidade: 'aluno', entidadeId: alunoId, accao: 'pagamento_por_facturar',
      depois: { recibo: pagamento.numeroTexto, total: pagamento.total.kwanzas, motivos, ...(origem ? { regista: String(origem) } : {}) } }));
  }

  // ------------------------------------------------------------------ A factura que o cliente já tem

  async #origem(documentos, escolaId, { origem: letra, serie, numero, data }) {
    const origem = letra === 'M' ? FacturaDeOrigem.doPapel({ serie: serie ?? '', numero, data }) : FacturaDeOrigem.doDuplicado({ numero, data });
    if (!origem.papel) {
      if (!(await documentos.jaSeRepos(escolaId))) throw regra('Só se registam duplicados depois de se repor uma cópia da base de dados.');
      const recibo = await documentos.reciboDaFactura(escolaId, origem.numeroCompleto);
      if (recibo) throw conflito(`A ${origem} não se perdeu: é a do recibo ${recibo}.`);
    }
    const recibo = await documentos.reciboDaOrigem(escolaId, origem);
    if (recibo) throw conflito(`A ${origem} já entrou, no recibo ${recibo}. Cada uma só entra uma vez.`);
    return origem;
  }

  /** A AGT já tem a factura do duplicado: não se emite outra, só se liga ao pagamento. */
  async #ligarRecuperada(reposicoes, u, { dados, origem, pagamento, alunoId }) {
    const factura = await reposicoes.recuperado(u.escolaId, dados, origem.numeroCompleto);
    if (!factura) return null;
    if (factura.pagamento_id) throw conflito(`A ${origem} já entrou com outro pagamento.`);
    if (Number(factura.total) !== pagamento.total.kwanzas) {
      throw regra(`A ${origem} é de ${Dinheiro.kwanzas(factura.total)} na AGT, e este pagamento é de ${pagamento.total}. Confirme as cobranças.`);
    }
    return async (eventos) => {
      await reposicoes.ligar(u.escolaId, dados, factura.numero, pagamento.id);
      eventos.registar(new DadosAlterados(u, { entidade: 'aluno', entidadeId: alunoId, accao: 'recuperar_factura',
        depois: { factura: factura.numero, recibo: pagamento.numeroTexto, total: pagamento.total.kwanzas } }));
      return factura.numero;
    };
  }

  async #ano(facturacao) { return Number(hojeEmAngola((await facturacao.agora()).getTime()).slice(0, 4)); }

  #escolher(estabelecimentos, id, ano) {
    if (id) {
      const escolhido = estabelecimentos.find((e) => e.id === id);
      if (!escolhido) throw regra(`O estabelecimento escolhido não está em uso ou não tem uma série de factura-recibo de ${ano}.`);
      return escolhido;
    }
    if (!estabelecimentos.length) throw regra(`Não há uma série de factura-recibo de ${ano} aberta para um estabelecimento em uso.`);
    if (estabelecimentos.length > 1) throw regra('A escola factura em mais de um estabelecimento: escolha em qual foi este pagamento.');
    return estabelecimentos[0];
  }

  /** O NIF que vai na factura: o que o encarregado já tem (e que não muda) ou, da primeira vez, o que se indicar. */
  #nif(aQuem, indicado) {
    if (!indicado) return aQuem.nif;
    const { valor } = Nif.de(indicado);
    if (!aQuem.encarregado_id) throw regra('Para facturar com NIF, registe primeiro o encarregado do aluno.');
    if (aQuem.nif && aQuem.nif !== valor) throw regra(`${aQuem.nome} já tem facturas com outro NIF, e ele não muda depois da primeira.`);
    return valor;
  }
}
