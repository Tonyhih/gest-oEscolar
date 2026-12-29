import { DadosAlterados, FacturaCorrigida } from '../../dominio/partilhado/eventos.js';
import { conflito, naoEncontrado, regra } from '../../dominio/partilhado/erros.js';
import { Dinheiro } from '../../dominio/partilhado/Dinheiro.js';
import { ClienteFiscal, DadosFiscais, DocumentoFiscal, FacturaDoPagamento, Nif } from '../../dominio/facturacao/index.js';
import { EmissaoFiscal } from './EmissaoFiscal.js';

/**
 * Desfazer ou corrigir o que já se emitiu, sempre com outro documento: a nota de crédito que anula uma factura ou devolve parte
 * dela, e o que sai no lugar de um rejeitado pela AGT. Como a FacturacaoDosPagamentos, não é um caso de uso: trabalha dentro da
 * transacção de quem anula o pagamento ou do pedido do director.
 *
 * Só há nota de crédito sobre uma factura que a AGT já deu por válida. A factura fica anulada quando a AGT validar a nota
 * (envio/RegistarResposta.js), e não antes.
 */
export class CorreccaoDeDocumentos {
  #naTransaccao;

  /**
   * @param {{ naTransaccao: (cliente: any) => { facturacao: any, documentos: import('../../repositorios/RepositorioDocumentosFiscais.js').ConsultasDocumentosFiscais,
   *   integridade: import('../../repositorios/RepositorioIntegridadeFiscal.js').ConsultasIntegridadeFiscal, fecho: any } }} dependencias
   */
  constructor({ naTransaccao }) { this.#naTransaccao = naTransaccao; }

  /**
   * O que acontece às facturas de um pagamento que se anula. Sem facturas, ou só com rejeitadas, nada. De cada uma válida sai uma
   * nota de crédito com o que ainda falta devolver dela; a que já foi toda devolvida, ou toda abatida mês a mês, não leva nenhuma.
   * Enquanto a AGT não responder a todas, o pagamento não se anula: não se sabe ainda o que há para desfazer.
   *
   * As facturas de ensaio de uma escola que entretanto desligou o módulo, ou mudou de ambiente, não têm valor fiscal nem série
   * onde se passe a nota: o pagamento anula-se sem ela.
   * @param {any} cliente o da transacção @param {any} eventos @param {{ id: string, escolaId: string }} u
   * @param {{ pagamentoId: string, alunoId: string, motivo: string }} pedido
   * @returns {Promise<{ id: string, numero: string }[]>} as notas de crédito que saíram
   */
  async anularFacturasDoPagamento(cliente, eventos, u, { pagamentoId, alunoId, motivo }) {
    const consultas = this.#naTransaccao(cliente);
    const facturas = await consultas.documentos.documentosDoPagamento(pagamentoId, u.escolaId);
    if (!facturas.length) {
      const recuperada = await consultas.reposicoes.doPagamento(pagamentoId, u.escolaId);
      if (recuperada) {
        throw conflito(`A factura ${recuperada} deste pagamento perdeu-se ao repor uma cópia da base e só a AGT a tem. Para o anular, fale com a equipa do PJschool.`);
      }
      return [];
    }
    const [{ ambiente }] = facturas;
    if (ambiente !== 'producao') {
      const ligada = await consultas.facturacao.ligada(u.escolaId);
      if (!ligada || (await consultas.facturacao.dadosFiscais(u.escolaId))?.ambiente !== ambiente) return [];
    }
    const porDecidir = facturas.find((f) => f.estado !== 'valido');
    if (porDecidir) {
      throw conflito(`A factura ${porDecidir.numero} deste pagamento ainda espera pela AGT. O pagamento só se pode anular depois da resposta dela: tente mais tarde.`);
    }
    const notas = [];
    for (const { id } of facturas) {
      const { factura, notas: anteriores } = await this.#factura(consultas, id, u.escolaId);
      if (factura.resto(anteriores).length) notas.push(await this.#passarNota(consultas, eventos, u, { facturaId: id, alunoId, motivo }));
    }
    return notas;
  }

  /**
   * Devolve parte de uma factura, linha a linha.
   * @param {any} cliente @param {any} eventos @param {{ id: string, escolaId: string }} u
   * @param {{ facturaId: string, motivo: string, linhas: { ordem: number, valor: number }[] }} pedido valor: quanto se devolve da linha, com IVA
   */
  async rectificar(cliente, eventos, u, { facturaId, motivo, linhas }) {
    const consultas = this.#naTransaccao(cliente);
    const factura = await this.#documento(consultas, facturaId, u.escolaId);
    if (factura.pagamento_estado !== 'valido') throw conflito(`O pagamento da factura ${factura.numero} já foi anulado.`);
    // Tudo devolvido de uma vez é uma anulação, e essa faz-se com o pagamento: as propinas voltam a ficar por pagar
    const facturas = await consultas.documentos.facturasDoPagamento(factura.pagamento_id, u.escolaId);
    const { factura: original, notas } = await this.#factura(consultas, facturaId, u.escolaId);
    const devolvido = Dinheiro.somarKwanzas(linhas.map((l) => l.valor));
    if (facturas.length === 1 && !notas.length && devolvido.igual(original.totais.total)) throw regra('Para devolver a factura toda, anule o pagamento na ficha do aluno.');
    return this.#passarNota(consultas, eventos, u, { facturaId, alunoId: factura.aluno_id, motivo,
      partes: linhas.map(({ ordem, valor }) => ({ ordem, preco: Dinheiro.kwanzas(valor) })) });
  }

  /**
   * Emite outro documento no lugar de um rejeitado pela AGT.
   * @param {any} cliente @param {any} eventos @param {{ id: string, escolaId: string }} u
   * @param {{ documentoId: string, nif?: string|null, motivo?: string }} pedido
   *   nif, numa factura: o certo, ou null para sair como consumidor final; sem ele, fica o que estava. motivo, numa nota de crédito: outro texto
   */
  async substituir(cliente, eventos, u, { documentoId, nif, motivo }) {
    const consultas = this.#naTransaccao(cliente);
    const antigo = await this.#documento(consultas, documentoId, u.escolaId);
    const substituto = await consultas.documentos.substitutoDe(antigo.id, u.escolaId);
    if (substituto) throw conflito(`${antigo.numero} já foi substituído por ${substituto}.`);
    if (antigo.estado !== 'rejeitado') throw conflito(`${antigo.numero} não foi rejeitado pela AGT: só se substitui um documento rejeitado.`);
    return antigo.tipo === 'NC' ? this.#substituirNota(consultas, eventos, u, antigo, motivo) : this.#substituirFactura(consultas, eventos, u, antigo, nif);
  }

  // ------------------------------------------------------------------ Notas de crédito

  /** Uma factura e as notas de crédito que contam. */
  async #factura({ documentos, integridade }, id, escolaId) {
    const ler = async (documentoId) => DocumentoFiscal.daLinha(await integridade.documento(documentoId, escolaId));
    const notas = [];
    for (const nota of await documentos.notasDaFactura(id, escolaId)) notas.push(await ler(nota.id));
    return { factura: await ler(id), notas };
  }

  async #passarNota(consultas, eventos, u, { facturaId, alunoId, motivo, partes = null, antigo = null }) {
    const { integridade } = consultas;
    const { ambiente, numero } = await integridade.documento(facturaId, u.escolaId);
    const { emissao, dados } = await EmissaoFiscal.sobre(consultas, u, { ambiente, numero });
    const { factura: original, notas: anteriores } = await this.#factura(consultas, facturaId, u.escolaId);
    const corrige = antigo && DocumentoFiscal.daLinha(await integridade.documento(antigo.id, u.escolaId));

    const { id, documento } = await emissao.emitir(u, { tipo: 'NC', estabelecimentoId: original.estabelecimentoId, dados,
      referenciaId: facturaId, corrigeId: antigo?.id ?? null },
    ({ serie, data, escola }) => DocumentoFiscal.emitirNotaCredito({ serie, data, escola, original, motivo, partes, anteriores, corrige }));
    eventos.registar(new DadosAlterados(u, { entidade: 'aluno', entidadeId: alunoId, accao: 'emitir_nota_credito', justificacao: documento.motivo,
      depois: { notaCredito: documento.numero, factura: original.numero, natureza: documento.natureza, total: documento.totais.total.kwanzas,
        ...(antigo ? { substitui: antigo.numero } : {}), ambiente: dados.ambiente } }));
    // Quando se anula o pagamento, a família já é avisada disso (PagamentoAnulado)
    if (documento.natureza === 'rectificacao' || antigo) {
      eventos.registar(new FacturaCorrigida(u, { alunoId, documentoId: id, numero: documento.numero, factura: original.numero, credito: documento.totais.total.kwanzas,
        substitui: antigo?.numero ?? null }));
    }
    return { id, numero: documento.numero };
  }

  async #substituirNota(consultas, eventos, u, antigo, motivo) {
    let partes = null;
    if (antigo.natureza === 'rectificacao') {
      const { linhas } = DocumentoFiscal.daLinha(await consultas.integridade.documento(antigo.id, u.escolaId));
      partes = linhas.map((l) => ({ ordem: l.ordemOriginal, preco: l.totais.total }));
    }
    await consultas.documentos.paraCorrigir(antigo.referencia_documento_id, u.escolaId); // bloqueia a factura
    return this.#passarNota(consultas, eventos, u, { facturaId: antigo.referencia_documento_id, alunoId: antigo.aluno_id, motivo: motivo ?? antigo.motivo, partes, antigo });
  }

  // ------------------------------------------------------------------ Factura no lugar de uma rejeitada

  async #substituirFactura(consultas, eventos, u, antigo, nif) {
    const { documentos, integridade } = consultas;
    const { estado } = await documentos.pagamentoComItens(antigo.pagamento_id, u.escolaId);
    if (estado !== 'valido') throw conflito(`O pagamento da factura ${antigo.numero} foi anulado: não é precisa outra no lugar dela.`);
    const corrige = DocumentoFiscal.daLinha(await integridade.documento(antigo.id, u.escolaId));
    const rubricas = await documentos.rubricasDasCobrancas(corrige.linhas.map((l) => l.cobrancaId), u.escolaId);
    const { emissao, dados } = await EmissaoFiscal.sobre(consultas, u, antigo);
    const fiscais = DadosFiscais.daLinha(dados);
    fiscais.exigirProntos();
    const { provincia } = await documentos.escolaQueFactura(u.escolaId);
    const linhas = FacturaDoPagamento.refazer(corrige, rubricas, { fiscais, provincia });
    FacturaDoPagamento.conferir([{ linhas }], corrige.totais.total);
    const quem = await this.#acertarCliente(documentos, u, antigo.aluno_id, nif);

    const { id, documento, momento } = await emissao.emitir(u, { tipo: antigo.tipo, estabelecimentoId: antigo.estabelecimento_id, dados,
      pagamentoId: antigo.pagamento_id, corrigeId: antigo.id, adiantamentoId: antigo.adiantamento_documento_id, recuperacao: corrige.origem !== null,
      // Uma factura em papel que saiu com a data do papel sai outra vez com ela
      dataDoPapel: corrige.origem?.papel && corrige.data === corrige.origem.data ? corrige.data : null },
    ({ serie, data, escola }) => DocumentoFiscal.emitirFactura({ tipo: antigo.tipo, serie, data, escola, linhas, corrige, cliente: new ClienteFiscal(quem) }));
    await documentos.marcarRubricasFacturadas([...new Set(rubricas.map((r) => r.id))], u.escolaId, momento);
    eventos.registar(new DadosAlterados(u, { entidade: 'aluno', entidadeId: antigo.aluno_id, accao: 'substituir_factura',
      antes: { factura: antigo.numero, nif: corrige.cliente.nif },
      depois: { factura: documento.numero, nif: documento.cliente.nif, total: documento.totais.total.kwanzas, ambiente: dados.ambiente } }));
    eventos.registar(new FacturaCorrigida(u, { alunoId: antigo.aluno_id, documentoId: id, numero: documento.numero, substitui: antigo.numero }));
    return { id, numero: documento.numero };
  }

  /**
   * A quem sai a nova. O NIF guardado só se troca ou se tira enquanto a AGT tiver rejeitado tudo o que o levou, e com ele vem
   * o nome que está hoje na ficha: podia ser esse o erro.
   */
  async #acertarCliente(documentos, u, alunoId, indicado) {
    const c = await documentos.clienteDoAluno(alunoId, u.escolaId);
    const novo = indicado === undefined ? c.nif : indicado === null ? null : Nif.de(indicado).valor;
    if (novo && !c.encarregado_id) throw regra('Para facturar com NIF, registe primeiro o encarregado do aluno.');
    if (c.nif_fixo) {
      if (novo !== c.nif) throw regra(`Há outros documentos com o NIF ${c.nif} que contam ou esperam pela AGT, e por isso ele não se troca.`);
      return { nome: c.nome, morada: c.morada, nif: c.nif };
    }
    if (c.nif) await documentos.esquecerNifDoCliente(c.encarregado_id, u.escolaId);
    if (novo) await documentos.guardarNifDoCliente(u.escolaId, { encarregadoId: c.encarregado_id, nif: novo, nome: c.nome_actual }, u.id);
    return { nome: c.nome_actual, morada: c.morada, nif: novo };
  }

  // ------------------------------------------------------------------ Comum

  async #documento({ documentos }, id, escolaId) {
    const d = await documentos.paraCorrigir(id, escolaId);
    if (!d) throw naoEncontrado('Factura');
    return d;
  }
}
