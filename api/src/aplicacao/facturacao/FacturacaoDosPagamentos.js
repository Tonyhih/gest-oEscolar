import { DadosAlterados } from '../../dominio/partilhado/eventos.js';
import { conflito, naoEncontrado, regra } from '../../dominio/partilhado/erros.js';
import { ClienteFiscal, DadosFiscais, DocumentoFiscal, FacturaDoPagamento, Nif, ProgramaFiscal } from '../../dominio/facturacao/index.js';
import { hojeEmAngola } from '../../util/relogio.js';
import { Numeracao } from './Numeracao.js';

const FR = 'FR';

/**
 * A factura-recibo de cada pagamento. Não é um caso de uso: trabalha dentro da transacção de quem regista ou anula o
 * pagamento (as finanças), para ficarem gravados os dois ou nenhum.
 *
 * Só factura a escola com o módulo ligado e com alguma série da AGT. Desligado, ou enquanto a escola ainda prepara os dados
 * e não tem série, o pagamento regista-se sem factura, como sempre. A partir da primeira série não há pagamento sem
 * factura: se faltar alguma coisa, o pagamento é recusado e diz o quê. A excepção são os que têm multa por atraso ou um mês
 * adiantado: registam-se sem factura, com o motivo guardado, até se saber como se facturam (FacturaDoPagamento). O mesmo
 * acontece enquanto a emissão da escola estiver parada por uma verificação ter encontrado uma factura alterada.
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
    return {
      estabelecimentos: dados ? await documentos.estabelecimentosParaFacturar(escolaId, { ...dados, ano: await this.#ano(facturacao) }) : [],
      cliente: { nome: cliente.nome, nif: cliente.nif, aceitaNif: cliente.encarregado_id !== null },
      semValorFiscal: dados?.ambiente !== 'producao',
      ...(await facturacao.emissaoParada(escolaId) ? { emissaoParada: true } : {}),
    };
  }

  /**
   * Confirma tudo o que a factura precisa, antes de o pagamento se gravar. Os bloqueios que faz (dados fiscais, estabelecimento
   * e rubricas) têm de vir antes do da escola, que dá o número do recibo: é a ordem em que os ecrãs do director os pedem, e
   * ao contrário os dois podiam travar-se.
   * @param {any} cliente o da transacção do pagamento
   * @param {{ id: string, escolaId: string }} u
   * @param {{ pagamento: import('../../dominio/financas/index.js').Pagamento, alunoId: string, estabelecimentoId?: string, nifCliente?: string }} pedido
   * @returns {Promise<null | ((eventos: any) => Promise<any>)>} null se a escola não factura; senão, a função que emite
   *   a factura-recibo (ou guarda porque ficou por facturar), a chamar depois de o pagamento ter id
   */
  async preparar(cliente, u, { pagamento, alunoId, estabelecimentoId, nifCliente }) {
    const { facturacao, documentos, fecho } = this.#naTransaccao(cliente);
    const escola = await documentos.escolaQueFactura(u.escolaId);
    if (!escola) return null;

    const rubricas = await documentos.rubricasDasCobrancas(pagamento.itens.map((i) => i.cobranca.id), u.escolaId);
    const aQuem = await documentos.clienteDoAluno(alunoId, u.escolaId);
    const nif = this.#nif(aQuem, nifCliente);
    const motivos = FacturaDoPagamento.motivosSemFactura(pagamento, rubricas);
    if (await facturacao.emissaoParada(u.escolaId)) motivos.push('emissao_parada');
    if (motivos.length) {
      // Bloqueia já o estabelecimento, pela mesma razão
      if (estabelecimentoId && !(await facturacao.estabelecimento(estabelecimentoId, u.escolaId))) throw naoEncontrado('Estabelecimento');
      return (eventos) => this.#deixarPorFacturar(documentos, eventos, u, { pagamento, alunoId, motivos, estabelecimentoId, nif });
    }

    const dados = await facturacao.dadosFiscais(u.escolaId, { fixar: true });
    if (!dados) throw regra('Faltam os dados fiscais da escola.');
    const fiscais = DadosFiscais.daLinha(dados);
    fiscais.exigirProntos();
    if (fiscais.modo !== 'factura_recibo') {
      throw regra('A escola escolheu factura todos os meses e recibo quando se paga, e o PJschool ainda só emite facturas-recibo.');
    }
    const ano = await this.#ano(facturacao);
    const estabelecimento = this.#escolher(await documentos.estabelecimentosParaFacturar(u.escolaId, { ...dados, ano }, { fixar: true }), estabelecimentoId, ano);
    // Em ensaio a chave cria-a o programa. A sério, sem a da AGT a factura ficava por assinar e não se podia entregar
    if (dados.ambiente !== 'simulado' && !(await facturacao.chaveEmVigor(u.escolaId, dados))) {
      throw regra('A escola ainda não pode facturar: falta a chave da AGT. O director guarda-a em Configuração › Dados fiscais.');
    }
    const linhas = FacturaDoPagamento.linhas(pagamento, rubricas, { regimeIva: fiscais.regimeIva, provincia: escola.provincia });

    return (eventos) => new Numeracao(facturacao).comNumero(u.escolaId, { tipo: FR, estabelecimentoId: estabelecimento.id },
      async ({ serie, serieId, momento, data, escola: emissor }) => {
        const sequencia = serie.proximo;
        const documento = DocumentoFiscal.emitirFactura({ tipo: FR, serie, data, escola: emissor, linhas,
          cliente: new ClienteFiscal({ nome: aQuem.nome, morada: aQuem.morada, nif }) });
        if (!documento.totais.total.igual(pagamento.total)) {
          throw new Error(`A factura dá ${documento.totais.total} e o pagamento ${pagamento.total}.`);
        }
        const id = await documentos.gravar(u.escolaId, documento, { serieId, sequencia, ambiente: dados.ambiente, momento, pagamentoId: pagamento.id, utilizadorId: u.id,
          versaoPrograma: ProgramaFiscal.VERSAO });
        await fecho.executar(u.escolaId, id);
        await documentos.marcarRubricasFacturadas([...new Set(rubricas.map((r) => r.id))], u.escolaId, momento);
        if (nif && !aQuem.nif) await documentos.guardarNifDoCliente(u.escolaId, { encarregadoId: aQuem.encarregado_id, nif, nome: documento.cliente.nome }, u.id);
        eventos.registar(new DadosAlterados(u, { entidade: 'aluno', entidadeId: alunoId, accao: 'emitir_factura_recibo',
          depois: { factura: documento.numero, recibo: pagamento.numeroTexto, total: documento.totais.total.kwanzas,
            iva: documento.totais.imposto.kwanzas, ambiente: dados.ambiente } }));
        return documento.numero;
      });
  }

  async #deixarPorFacturar(documentos, eventos, u, { pagamento, alunoId, motivos, estabelecimentoId = null, nif }) {
    await documentos.guardarPorFacturar(u.escolaId, { pagamentoId: pagamento.id, motivos, estabelecimentoId, nif });
    eventos.registar(new DadosAlterados(u, { entidade: 'aluno', entidadeId: alunoId, accao: 'pagamento_por_facturar',
      depois: { recibo: pagamento.numeroTexto, total: pagamento.total.kwanzas, motivos } }));
  }

  /** Um pagamento com factura não se anula: a factura já existe, e só uma nota de crédito a desfaz. */
  async exigirSemFactura(cliente, escolaId, pagamentoId) {
    const documento = await this.#naTransaccao(cliente).documentos.documentoDoPagamento(pagamentoId, escolaId);
    if (documento) {
      throw conflito(`Este pagamento tem a factura-recibo ${documento.numero}, que não se apaga: anula-se com uma nota de crédito, que o PJschool ainda não emite.`);
    }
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
