import { conflito, regra } from '../partilhado/erros.js';
import { Dinheiro } from '../partilhado/Dinheiro.js';
import { nomeMes } from '../financas/RelatorioFinanceiro.js';
import { FacturaDeOrigem } from './FacturaDeOrigem.js';
import { TipoDocumentoFiscal } from './TipoDocumentoFiscal.js';

const FORMATOS = Object.freeze(['a4', 'talao']);

/** As posições da assinatura que se escrevem no rodapé: as da regra antiga da AGT (Decreto Executivo 74/19), por confirmar no modelo novo. */
const POSICOES = Object.freeze([1, 11, 21, 31]);

/** @param {string} tipo */
const nomeDe = (tipo) => (TipoDocumentoFiscal.de(tipo).credito ? 'A nota de crédito' : 'A factura');
/** Só o Regime Geral cobra IVA em Cabinda com estas taxas (RegrasFiscais.cabindaTaxaBens). */
const DE_CABINDA = ['1', '2'];
const kz = (texto) => Dinheiro.kwanzas(texto);

/**
 * Uma impressão de uma factura ou de uma nota de crédito: o que o papel tem de dizer, igual em A4 e em talão. Recebe-a tal como está na base de
 * dados, em texto (ConteudoFiscal), e não volta a fazer as contas dela.
 *
 * A primeira é o original; as seguintes são 2.ª via. Enquanto a factura não for de produção, ou for de formação, o papel diz
 * que não tem valor fiscal.
 */
export class ImpressaoFiscal {
  static get FORMATOS() { return FORMATOS; }

  #documento;
  #estado;
  #ordem;
  #complementos;

  /**
   * @param {{ documento: Record<string, any>, estado: string, ordem: number, complementos: Record<string, any> }} dados
   *   ordem: 1 é o original; complementos: o que se imprime e não está na factura (ImpressaoFiscal.complementos)
   */
  constructor({ documento, estado, ordem, complementos }) {
    if (!Number.isInteger(ordem) || ordem < 1) throw new TypeError(`Ordem de impressão inválida: ${ordem}`);
    this.#documento = documento;
    this.#estado = estado;
    this.#ordem = ordem;
    this.#complementos = complementos;
    Object.freeze(this);
  }

  /**
   * Recusa imprimir o que não se pode entregar: um documento ainda sem assinatura ou rejeitado pela AGT. Não espera pela
   * resposta da AGT: a lei manda entregar primeiro.
   * @param {{ tipo: string, numero: string, estado: string }} documento
   */
  static exigirImprimivel({ tipo, numero, estado }) {
    if (TipoDocumentoFiscal.de(tipo).recibo) throw regra(`O PJschool ainda só imprime facturas e notas de crédito, e ${numero} não é uma.`);
    const nome = nomeDe(tipo);
    if (estado === 'por_assinar') throw conflito(`${nome} ${numero} ainda está a ser assinada. Tente de novo dentro de instantes.`);
    if (estado === 'rejeitado') throw conflito(`A AGT rejeitou ${nome.toLowerCase()} ${numero}: não se pode entregar. É preciso emitir outra no lugar dela.`);
  }

  /**
   * O que o papel mostra e a factura não guarda. Copia-se com o original e as 2.ªs vias repetem-no.
   * @param {Record<string, any>} l a linha da base de dados
   * @param {{ nome: string, validacao: string }|null} programa como está registado na AGT; só é obrigatório em produção
   */
  static complementos(l, programa) {
    if (l.ambiente === 'producao' && !programa) throw regra('O servidor ainda não tem o nome e o número com que a AGT validou o programa.');
    return {
      aluno: { nome: l.aluno_nome, numeroProcesso: l.numero_processo },
      recibo: `${l.recibo_numero}/${l.recibo_ano}`,
      pagamento: { metodo: l.metodo, referencia: l.referencia, data: l.data_pagamento },
      estabelecimento: { nome: l.estabelecimento_nome, morada: l.estabelecimento_morada },
      programa: programa ? { nome: programa.nome, validacao: programa.validacao } : null,
    };
  }

  get original() { return this.#ordem === 1; }
  get via() { return this.original ? 'Original' : '2.ª via, em conformidade com a original'; }
  get semValorFiscal() { return this.#documento.ambiente !== 'producao' || this.#documento.formacao === 'true'; }

  /** O que tem de saltar à vista no topo, por ordem de importância. */
  get avisos() {
    const d = this.#documento;
    return [
      ...(this.semValorFiscal ? ['SEM VALOR FISCAL'] : []),
      ...(d.formacao === 'true' ? ['Documento emitido para fins de Formação'] : []),
      ...(this.#estado === 'anulado' ? ['ANULADA'] : []),
      ...(d.contingencia === 'true' ? ['Emitido em contingência, pendente de autorização'] : []),
    ];
  }

  /** Quatro caracteres da assinatura e o programa que emitiu, com a versão que tinha nesse dia. */
  get rodape() {
    const { assinatura, ambiente, versao_programa: versao } = this.#documento;
    const texto = assinatura.split('.')[2];
    const caracteres = POSICOES.map((p) => texto[p - 1]).join('');
    const { programa } = this.#complementos;
    const nome = `${programa?.nome ?? 'PJschool'} ${versao}`;
    return ambiente === 'producao'
      ? `${caracteres}-Processado por programa validado n.º ${programa.validacao} · ${nome}`
      : `${caracteres} · ${nome} · Programa ainda não validado pela AGT`;
  }

  /** O IVA junto por taxa ou por motivo de não haver, na ordem em que aparece nas linhas. */
  get impostos() {
    const grupos = new Map();
    for (const l of this.#documento.linhas) {
      const chave = l.codigo_isencao ?? l.taxa;
      const g = grupos.get(chave) ?? { nome: l.codigo_isencao ? `Sem IVA (${l.codigo_isencao})` : `IVA ${l.taxa.replace('.', ',')}%${DE_CABINDA.includes(l.taxa) ? ' (Cabinda)' : ''}`, mencao: l.mencao,
        base: Dinheiro.ZERO, imposto: Dinheiro.ZERO };
      grupos.set(chave, { ...g, base: g.base.mais(kz(l.liquido)), imposto: g.imposto.mais(kz(l.imposto)) });
    }
    return [...grupos.values()].map((g) => ({ ...g, base: g.base.kwanzas, imposto: g.imposto.kwanzas }));
  }

  /**
   * Tudo o que o PDF escreve, em valores simples (atravessa para o trabalhador dos PDF).
   * @param {{ formato: string, enderecoConsulta: string }} opcoes enderecoConsulta: o que o código QR abre
   */
  paraPdf({ formato, enderecoConsulta }) {
    const d = this.#documento;
    const { aluno, recibo, pagamento, estabelecimento } = this.#complementos;
    return {
      formato, enderecoConsulta, titulo: TipoDocumentoFiscal.de(d.tipo).nome, numero: d.numero, via: this.via, avisos: this.avisos,
      semValorFiscal: this.semValorFiscal, rodape: this.rodape, data: d.data, emitidoEm: `${d.emitido_em}Z`,
      emissor: { nome: d.emissor_nome, nif: d.emissor_nif, morada: d.emissor_morada }, estabelecimento,
      cliente: { nome: d.cliente_nome, nif: d.cliente_nif, morada: d.cliente_morada },
      aluno, recibo, pagamento,
      // Numa nota de crédito, a factura e o motivo; num documento que veio no lugar de um rejeitado, o número dele
      credito: d.referencia_numero ? { factura: d.referencia_numero, motivo: d.motivo, anula: d.natureza === 'anulacao', mes: d.mes && nomeMes(d.mes.slice(0, 7)) } : null,
      // A factura de um mês que se pagou antes de começar: em que factura de adiantamento
      adiantamento: d.adiantamento_numero ? { factura: d.adiantamento_numero, mes: nomeMes(d.mes.slice(0, 7)) } : null,
      porConta: d.tipo === 'FA',
      substitui: d.corrige_numero ?? null,
      // Uma factura que já existia em papel: a série, o número e a data dele
      origem: d.origem ? { texto: `Regista a ${FacturaDeOrigem.daLinha(d)}`, data: d.origem_data, autorizacao: d.origem_autorizacao } : null,
      linhas: d.linhas.map((l) => ({ descricao: l.descricao, quantidade: Number(l.quantidade), unidade: l.unidade, preco: Number(l.preco_base),
        desconto: Number(l.desconto), taxa: Number(l.taxa), codigoIsencao: l.codigo_isencao, liquido: Number(l.liquido) })),
      impostos: this.impostos, liquido: Number(d.liquido), imposto: Number(d.imposto), total: Number(d.total),
    };
  }

  /** 'factura-FR-FRA1-42.pdf', 'factura-FR-FRA1-42-talao.pdf' ou 'nota-credito-NC-NCA1-3.pdf'. */
  static nomeDoFicheiro(numero, formato) {
    return `${numero.startsWith('NC ') ? 'nota-credito' : 'factura'}-${numero.replace(/[^A-Za-z0-9]+/g, '-')}${formato === 'talao' ? '-talao' : ''}.pdf`;
  }
}
