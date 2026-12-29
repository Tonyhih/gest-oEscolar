import { regra } from '../partilhado/erros.js';
import { Dinheiro } from '../partilhado/Dinheiro.js';
import { DadosFiscais } from './DadosFiscais.js';
import { FiscalidadeRubrica } from './FiscalidadeRubrica.js';
import { PrecoUnitario } from './PrecoUnitario.js';
import { TotaisFiscais } from './TotaisFiscais.js';

const DATA = /^\d{4}-\d{2}-\d{2}$/;
/** O fim do código da linha de uma multa: a rubrica é a mesma, e a AGT vê que não é o serviço. */
const MULTA = '-MULTA';
const MAXIMO = Object.freeze({ codigo: 60, descricao: 200, unidade: 20 });

/** Uma percentagem de 0 a 100 em centésimos (12,5% → 1250), ou null se não for. A AGT não usa mais de duas casas. */
function centesimos(percentagem) {
  const n = Number(percentagem);
  const c = Math.round(n * 100);
  return n >= 0 && n <= 100 && Math.abs(n * 100 - c) < 1e-6 ? c : null;
}

function texto(campo, valor) {
  const limpo = String(valor ?? '').trim();
  if (!limpo) throw regra(`Uma linha da factura está sem ${campo === 'descricao' ? 'descrição' : campo === 'codigo' ? 'código' : campo}.`);
  if (limpo.length > MAXIMO[campo]) throw regra(`A linha «${limpo.slice(0, 40)}…» é longa de mais: a AGT aceita ${MAXIMO[campo]} caracteres.`);
  return limpo;
}

/**
 * Uma linha de um documento fiscal, com as contas da AGT (serviço Registar Factura, esquema 2.0, «Regra de cálculo com
 * arredondamentos»):
 *
 * - preço unitário = preço base menos o desconto, sem arredondar;
 * - líquido = quantidade × preço unitário, cortado ao cêntimo;
 * - imposto = taxa × (quantidade × preço unitário, antes do corte), arredondado para cima ao cêntimo.
 *
 * As contas fazem-se em inteiros (PrecoUnitario): em vírgula flutuante, 14% de 50 Kz podia dar mais um cêntimo. O preço
 * base é sem IVA; o do preçário já o inclui e passa por daRubrica. A quantidade é inteira. Value Object imutável.
 */
export class LinhaFiscal {
  #codigo;
  #descricao;
  #tipoOperacao;
  #quantidade;
  #unidade;
  #precoBase;
  #desconto;
  #imposto;
  #cobrancaId;
  #dataServico;
  #ordemOriginal;
  #precoUnitario;
  #totais;

  /**
   * @param {{ codigo: string, descricao: string, tipoOperacao: string, quantidade?: number, unidade?: string, precoBase: Dinheiro|PrecoUnitario|string,
   *   desconto?: number, imposto: { taxa: number, codigoIsencao: string|null, mencao: string|null }, cobrancaId?: string|null,
   *   dataServico?: string|null, ordemOriginal?: number|null }} dados desconto em percentagem; dataServico em aaaa-mm-dd;
   *   ordemOriginal, numa nota de crédito: a posição da linha que rectifica na factura
   */
  constructor({ codigo, descricao, tipoOperacao, quantidade = 1, unidade = 'UN', precoBase, desconto = 0, imposto, cobrancaId = null,
    dataServico = null, ordemOriginal = null }) {
    this.#codigo = texto('codigo', codigo);
    this.#descricao = texto('descricao', descricao);
    this.#unidade = texto('unidade', unidade);
    if (!FiscalidadeRubrica.TIPOS_OPERACAO.includes(tipoOperacao)) throw new TypeError(`Tipo de operação desconhecido: ${tipoOperacao}`);
    if (!Number.isSafeInteger(quantidade)) throw new TypeError(`Quantidade inválida: ${quantidade}`);
    const base = PrecoUnitario.de(precoBase);
    if (quantidade < 1 || !base.positivo) throw regra(`A linha «${this.#descricao}» tem de ter quantidade e preço acima de zero.`);
    const descontoC = centesimos(desconto);
    if (descontoC === null) throw regra(`O desconto da linha «${this.#descricao}» tem de ficar entre 0 e 100%, com duas casas decimais.`);
    const taxaC = centesimos(imposto.taxa);
    if (taxaC === null) throw new TypeError(`Taxa de imposto inválida: ${imposto.taxa}`);
    if ((taxaC === 0) !== Boolean(imposto.codigoIsencao && imposto.mencao)) {
      throw new TypeError('Uma linha sem imposto leva o código e a menção da isenção; com imposto, não leva nenhum dos dois.');
    }
    if (dataServico !== null && !DATA.test(dataServico)) throw new TypeError(`Data do serviço inválida: ${dataServico}`);
    this.#tipoOperacao = tipoOperacao;
    this.#quantidade = quantidade;
    this.#precoBase = base;
    this.#desconto = descontoC / 100;
    this.#imposto = Object.freeze({ taxa: taxaC / 100, codigoIsencao: imposto.codigoIsencao ?? null, mencao: imposto.mencao ?? null });
    this.#cobrancaId = cobrancaId;
    this.#dataServico = dataServico;
    this.#ordemOriginal = ordemOriginal;

    this.#precoUnitario = base.comDesconto(descontoC);
    this.#totais = new TotaisFiscais({ liquido: this.#precoUnitario.vezes(quantidade), imposto: this.#precoUnitario.impostoDe(quantidade, taxaC) });
    Object.freeze(this);
  }

  /**
   * A linha do que se cobra por uma rubrica do preçário: uma unidade, com o imposto do regime de IVA da escola. O preço já
   * inclui o IVA (decisão de 26 dez 2026), por isso o total da linha é exactamente o que o encarregado paga. Uma linha por
   * cobrança: juntar várias numa quantidade podia falhar um cêntimo.
   *
   * Uma rubrica sem o tipo de operação e o IVA é recusada. A multa por atraso é uma linha à parte, da mesma rubrica, com o
   * IVA que a escola lhe dá (RegrasFiscais).
   * @param {{ id: string, nome: string, tipo_operacao: string|null, tratamento_iva: string|null }} rubrica
   * @param {{ regimeIva: string, regras?: import('./RegrasFiscais.js').RegrasFiscais, cabinda?: boolean, multa?: boolean, preco: Dinheiro, descricao?: string,
   *   cobrancaId?: string|null, dataServico?: string|null }} dados
   */
  static daRubrica(rubrica, { regimeIva, regras = undefined, cabinda = false, multa = false, preco, descricao = rubrica.nome, cobrancaId = null, dataServico = null }) {
    if (!DadosFiscais.REGIMES.includes(regimeIva)) throw new TypeError(`Regime de IVA desconhecido: ${regimeIva}`);
    const fiscalidade = FiscalidadeRubrica.paraFacturar(rubrica);
    const regime = /** @type {'geral'|'simplificado'|'exclusao'} */ (regimeIva);
    const imposto = multa ? fiscalidade.impostoDaMulta(regime, { regras, cabinda }) : fiscalidade.impostoNo(regime, { regras, cabinda });
    return new LinhaFiscal({ codigo: multa ? `${rubrica.id}${MULTA}` : rubrica.id, descricao, tipoOperacao: fiscalidade.tipoOperacao, imposto, cobrancaId, dataServico,
      precoBase: PrecoUnitario.semIva(preco, centesimos(imposto.taxa)) });
  }

  /** A linha tal como está na base de dados, com as colunas em texto (ConsultasIntegridadeFiscal). @param {Record<string, any>} l */
  static daLinha(l) {
    return new LinhaFiscal({ codigo: l.codigo, descricao: l.descricao, tipoOperacao: l.tipo_operacao, quantidade: Number(l.quantidade), unidade: l.unidade,
      precoBase: l.preco_base, desconto: Number(l.desconto), imposto: { taxa: Number(l.taxa), codigoIsencao: l.codigo_isencao, mencao: l.mencao },
      cobrancaId: l.cobranca_id, dataServico: l.data_servico, ordemOriginal: l.ordem_original === null ? null : Number(l.ordem_original) });
  }

  get codigo() { return this.#codigo; }
  /** Uma multa por atraso, e não o serviço. */
  get multa() { return this.#codigo.endsWith(MULTA); }
  get descricao() { return this.#descricao; }
  get tipoOperacao() { return this.#tipoOperacao; }
  get quantidade() { return this.#quantidade; }
  get unidade() { return this.#unidade; }
  /** O preço de uma unidade sem desconto e sem IVA. */
  get precoBase() { return this.#precoBase; }
  /** O preço de uma unidade já com o desconto, sem IVA. */
  get precoUnitario() { return this.#precoUnitario; }
  get desconto() { return this.#desconto; }
  /** O que se descontou na linha inteira: a diferença para o líquido, para as contas fecharem ao cêntimo. */
  get valorDesconto() {
    return this.#desconto ? this.#precoBase.vezes(this.#quantidade).mais(this.#totais.liquido.vezes(-1)) : Dinheiro.ZERO;
  }
  /** @returns {{ taxa: number, codigoIsencao: string|null, mencao: string|null }} */
  get imposto() { return this.#imposto; }
  get cobrancaId() { return this.#cobrancaId; }
  get dataServico() { return this.#dataServico; }
  get ordemOriginal() { return this.#ordemOriginal; }
  get totais() { return this.#totais; }

  /** As colunas da linha. Os preços vão em texto, com as casas todas. */
  paraLinha() {
    return { codigo: this.#codigo, descricao: this.#descricao, tipo_operacao: this.#tipoOperacao, quantidade: this.#quantidade, unidade: this.#unidade,
      preco_base: String(this.#precoBase), preco_unitario: String(this.#precoUnitario), desconto: this.#desconto, taxa: this.#imposto.taxa,
      codigo_isencao: this.#imposto.codigoIsencao, mencao: this.#imposto.mencao, liquido: this.#totais.liquido.kwanzas,
      imposto: this.#totais.imposto.kwanzas, data_servico: this.#dataServico, cobranca_id: this.#cobrancaId, ordem_original: this.#ordemOriginal };
  }

  /**
   * A linha de uma nota de crédito que devolve esta, toda ou em parte. O código, a operação e o imposto são os da factura,
   * mesmo que a rubrica tenha mudado entretanto.
   * @param {number} ordem a posição desta linha na factura, a contar de 1
   * @param {{ quantidade?: number, preco?: Dinheiro|null }} [parte] preco: quanto se devolve por unidade, com o IVA incluído
   */
  paraCredito(ordem, { quantidade = this.#quantidade, preco = null } = {}) {
    const unitario = preco && PrecoUnitario.semIva(preco, centesimos(this.#imposto.taxa));
    if (quantidade > this.#quantidade || unitario?.maiorQue(this.#precoUnitario)) {
      throw regra(`A nota de crédito não pode devolver mais do que a linha «${this.#descricao}» tem na factura.`);
    }
    return new LinhaFiscal({ codigo: this.#codigo, descricao: this.#descricao, tipoOperacao: this.#tipoOperacao, quantidade,
      unidade: this.#unidade, precoBase: unitario ?? this.#precoBase, desconto: unitario ? 0 : this.#desconto, imposto: this.#imposto,
      cobrancaId: this.#cobrancaId, dataServico: this.#dataServico, ordemOriginal: ordem });
  }

  /**
   * A linha da factura de um mês que se pagou adiantado, a partir desta, da factura de adiantamento: o imposto é o mesmo, para o
   * que se abate dar exactamente o que se factura.
   * @param {{ preco?: Dinheiro|null, dataServico: string }} dados preco: o que falta facturar, com IVA, se já se devolveu uma parte
   */
  doAdiantamento({ preco = null, dataServico }) {
    return new LinhaFiscal({ codigo: this.#codigo, descricao: this.#descricao, tipoOperacao: this.#tipoOperacao, quantidade: this.#quantidade, unidade: this.#unidade,
      precoBase: preco ? PrecoUnitario.semIva(preco, centesimos(this.#imposto.taxa)) : this.#precoBase, desconto: preco ? 0 : this.#desconto, imposto: this.#imposto,
      cobrancaId: this.#cobrancaId, dataServico });
  }
}
