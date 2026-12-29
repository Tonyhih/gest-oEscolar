import { DadosAlterados } from '../../dominio/partilhado/eventos.js';
import { conflito, naoEncontrado, regra } from '../../dominio/partilhado/erros.js';
import { ClienteFiscal, DadosFiscais, DocumentoFiscal, FacturaDeOrigem, FacturaDoPagamento, Nif, SituacaoDaEmissao } from '../../dominio/facturacao/index.js';
import { Cobranca, Pagamento } from '../../dominio/financas/index.js';
import { Dinheiro } from '../../dominio/partilhado/Dinheiro.js';
import { hojeEmAngola } from '../../util/relogio.js';
import { EmissaoFiscal } from './EmissaoFiscal.js';

const FR = 'FR';
const FA = 'FA';
/** O que fica na auditoria de cada uma. */
const ACCOES = { [FR]: 'emitir_factura_recibo', [FA]: 'emitir_factura_adiantamento' };

/**
 * As facturas de cada pagamento: uma factura-recibo do que já se prestou, com as multas, e uma de adiantamento dos meses por
 * começar (FacturaDoPagamento). Não é um caso de uso: trabalha dentro da transacção de quem regista o pagamento (as finanças),
 * para ficar gravado tudo ou nada. Desfazê-las é com a CorreccaoDeDocumentos; facturar cada mês adiantado quando ele começa, com a
 * RegularizacaoDeAdiantamentos.
 *
 * Só factura a escola com o módulo ligado e com alguma série da AGT. Desligado, ou enquanto a escola ainda prepara os dados
 * e não tem série, o pagamento regista-se sem factura, como sempre. A partir da primeira série não há pagamento sem
 * factura: se faltar alguma coisa, o pagamento é recusado e diz o quê. A excepção é enquanto a emissão da escola estiver parada
 * (SituacaoDaEmissao): uma factura alterada, uma cópia da base reposta por confirmar, ou mais de 60 dias sem a AGT responder. O
 * pagamento regista-se então por facturar, e o director factura-o quando ela voltar (facturarDepois).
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
   *   as facturas (ou guarda porque ficou por facturar), a chamar depois de o pagamento ter id
   */
  async preparar(cliente, u, { pagamento, alunoId, estabelecimentoId, nifCliente, facturaAnterior }) {
    const consultas = this.#naTransaccao(cliente);
    const { facturacao, documentos } = consultas;
    const escola = await documentos.escolaQueFactura(u.escolaId);
    if (!escola) {
      if (facturaAnterior) throw regra('Esta escola ainda não factura pelo PJschool: registe o pagamento sem indicar a factura.');
      return null;
    }
    const origem = facturaAnterior ? await this.#origem(documentos, u.escolaId, facturaAnterior) : null;
    const rubricas = await documentos.rubricasDasCobrancas(pagamento.itens.map((i) => i.cobranca.id), u.escolaId);
    const aQuem = await documentos.clienteDoAluno(alunoId, u.escolaId);
    const nif = this.#nif(aQuem, nifCliente);
    const pedido = { pagamento, alunoId, provincia: escola.provincia, rubricas, aQuem, nif, origem, estabelecimentoId };

    const ligar = await this.#ligarSeJaExistir(consultas, u, pedido);
    if (ligar) return ligar;
    const { impedimento } = await this.#situacao(facturacao, u.escolaId);
    if (impedimento) {
      // Bloqueia já o estabelecimento, pela mesma razão
      if (estabelecimentoId && !(await facturacao.estabelecimento(estabelecimentoId, u.escolaId))) throw naoEncontrado('Estabelecimento');
      return (eventos) => this.#deixarPorFacturar(documentos, eventos, u, { ...pedido, motivos: [impedimento] });
    }
    return this.#facturar(consultas, u, pedido);
  }

  /**
   * Factura um pagamento que se registou sem factura. As facturas levam a data de hoje, e as linhas a do pagamento.
   * @param {any} cliente o da transacção @param {any} eventos @param {{ id: string, escolaId: string }} u
   * @param {{ pagamentoId: string, estabelecimentoId?: string }} pedido estabelecimentoId: se não se indicou quando se pagou
   * @returns {Promise<string[]>} os números das facturas
   */
  async facturarDepois(cliente, eventos, u, { pagamentoId, estabelecimentoId }) {
    const consultas = this.#naTransaccao(cliente);
    const { facturacao, documentos } = consultas;
    const linha = await documentos.pagamentoComItens(pagamentoId, u.escolaId);
    // Depois do bloqueio: quem esperou por outro pedido já vê a factura que ele emitiu
    const guardado = linha && await documentos.porFacturar(pagamentoId, u.escolaId);
    if (!guardado) throw naoEncontrado('Pagamento por facturar');
    if (linha.estado !== 'valido') throw conflito(`O recibo ${linha.numero}/${linha.ano} foi anulado: já não é preciso facturá-lo.`);
    const escola = await documentos.escolaQueFactura(u.escolaId);
    if (!escola) throw regra('Esta escola ainda não factura pelo PJschool.');
    SituacaoDaEmissao.exigirSemImpedimento(await this.#situacao(facturacao, u.escolaId));

    const pagamento = FacturacaoDosPagamentos.#pagamento(linha);
    const rubricas = await documentos.rubricasDasCobrancas(pagamento.itens.map((i) => i.cobranca.id), u.escolaId);
    const aQuem = await documentos.clienteDoAluno(linha.aluno_id, u.escolaId);
    const pedido = { pagamento, alunoId: linha.aluno_id, provincia: escola.provincia, rubricas, aQuem, nif: aQuem.nif ?? guardado.nif,
      origem: FacturaDeOrigem.daLinha(guardado), estabelecimentoId: estabelecimentoId ?? guardado.estabelecimento_id ?? undefined };
    return (await this.#ligarSeJaExistir(consultas, u, pedido) ?? await this.#facturar(consultas, u, pedido))(eventos);
  }

  static #pagamento(l) {
    return new Pagamento({ id: l.id, numero: l.numero, ano: l.ano, data: l.data, metodo: l.metodo,
      itens: l.itens.map((i) => ({ cobranca: new Cobranca(i), valor: Dinheiro.kwanzas(i.valor), multa: Dinheiro.kwanzas(i.multa) })) });
  }

  async #situacao(facturacao, escolaId) {
    const dados = await facturacao.dadosFiscais(escolaId);
    return dados ? facturacao.comunicacao.situacao(escolaId, dados) : { impedimento: null };
  }

  /** Confirma tudo o que falta e devolve a função que emite. Quando há duas facturas, a de recibo sai sempre primeiro (Numeracao). */
  async #facturar({ facturacao, documentos, fecho }, u, { pagamento, alunoId, provincia, rubricas, aQuem, nif, origem, estabelecimentoId }) {
    const emissao = new EmissaoFiscal({ facturacao, documentos, fecho });
    const dados = await emissao.dados(u.escolaId);
    const fiscais = DadosFiscais.daLinha(dados);
    const hoje = hojeEmAngola((await facturacao.agora()).getTime());
    const ano = Number(hoje.slice(0, 4));
    // As séries do ano que passou fecham-se: um papel desse ano só se regista com a data de hoje
    const dataDoPapel = origem?.papel && fiscais.regras.dataDoPapel && origem.data.startsWith(`${ano}-`) ? origem.data : null;
    fiscais.exigirProntos(dataDoPapel);
    if (fiscais.modo !== 'factura_recibo') {
      throw regra('A escola escolheu factura todos os meses e recibo quando se paga, e o PJschool ainda só emite facturas-recibo.');
    }
    const estabelecimento = this.#escolher(await documentos.estabelecimentosParaFacturar(u.escolaId, { ...dados, ano }, { fixar: true }), estabelecimentoId, ano);
    await emissao.exigirChave(u.escolaId, dados);
    if (origem && !(await documentos.temSerieParaPapel(u.escolaId, { ...dados, ano, estabelecimentoId: estabelecimento.id }))) {
      throw regra('Ainda não há uma série da AGT para as facturas que já existiam em papel. O director pede-a em Pagamentos › Facturas.');
    }
    const facturas = FacturaDoPagamento.dividir(pagamento, rubricas, { fiscais, provincia, hoje, umaSo: origem !== null });
    FacturaDoPagamento.conferir(facturas, pagamento.total);
    if (facturas.some((f) => f.tipo === FA) && !(await facturacao.serieAberta(u.escolaId, { ...dados, estabelecimentoId: estabelecimento.id, tipo: FA, ano, contingencia: false, formacao: false }))) {
      throw regra('Este pagamento tem um mês que ainda não começou, e ainda não há uma série da AGT de facturas de adiantamento. O director pede-a em Pagamentos › Facturas.');
    }

    return async (eventos) => {
      const numeros = [];
      for (const { tipo, linhas } of facturas) {
        const { documento, momento } = await emissao.emitir(u, { tipo, estabelecimentoId: estabelecimento.id, dados, pagamentoId: pagamento.id, recuperacao: origem !== null, dataDoPapel },
          ({ serie, data, escola: emissor }) => DocumentoFiscal.emitirFactura({ tipo, serie, data, escola: emissor, linhas, origem,
            cliente: new ClienteFiscal({ nome: aQuem.nome, morada: aQuem.morada, nif }) }));
        if (!numeros.length) await documentos.marcarRubricasFacturadas([...new Set(rubricas.map((r) => r.id))], u.escolaId, momento);
        eventos.registar(new DadosAlterados(u, { entidade: 'aluno', entidadeId: alunoId, accao: ACCOES[tipo],
          depois: { factura: documento.numero, ...(origem ? { regista: String(origem) } : {}), ...(documento.contingencia ? { contingencia: true } : {}), recibo: pagamento.numeroTexto,
            total: documento.totais.total.kwanzas, iva: documento.totais.imposto.kwanzas, ambiente: dados.ambiente } }));
        numeros.push(documento.numero);
      }
      if (nif && !aQuem.nif) await documentos.guardarNifDoCliente(u.escolaId, { encarregadoId: aQuem.encarregado_id, nif, nome: aQuem.nome }, u.id);
      return numeros;
    };
  }

  async #deixarPorFacturar(documentos, eventos, u, { pagamento, alunoId, motivos, estabelecimentoId = null, nif, origem }) {
    await documentos.guardarPorFacturar(u.escolaId, { pagamentoId: pagamento.id, motivos, estabelecimentoId, nif, origem });
    eventos.registar(new DadosAlterados(u, { entidade: 'aluno', entidadeId: alunoId, accao: 'pagamento_por_facturar',
      depois: { recibo: pagamento.numeroTexto, total: pagamento.total.kwanzas, motivos, ...(origem ? { regista: String(origem) } : {}) } }));
  }

  // ------------------------------------------------------------------ A factura que o cliente já tem

  async #origem(documentos, escolaId, { origem: letra, serie, numero, data, autorizacao }) {
    const origem = letra === 'M' ? FacturaDeOrigem.doPapel({ serie: serie ?? '', numero, data, autorizacao }) : FacturaDeOrigem.doDuplicado({ numero, data });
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
  async #ligarSeJaExistir({ facturacao, reposicoes }, u, { origem, pagamento, alunoId }) {
    const dados = origem && !origem.papel ? await facturacao.dadosFiscais(u.escolaId) : null;
    if (!dados) return null;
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
      return [factura.numero];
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
