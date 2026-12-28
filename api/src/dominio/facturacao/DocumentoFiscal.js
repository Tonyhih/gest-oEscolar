import { conflito, regra } from '../partilhado/erros.js';
import { ClienteFiscal } from './ClienteFiscal.js';
import { EstadoDocumentoFiscal } from './EstadoDocumentoFiscal.js';
import { FacturaDeOrigem } from './FacturaDeOrigem.js';
import { LinhaFiscal } from './LinhaFiscal.js';
import { TipoDocumentoFiscal } from './TipoDocumentoFiscal.js';
import { TotaisFiscais } from './TotaisFiscais.js';

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const MES = /^\d{4}-\d{2}-01$/;
const NATUREZAS = Object.freeze(['anulacao', 'rectificacao']);
const MOTIVO_MAXIMO = 60; // o que a AGT aceita

/**
 * Um documento fiscal: factura-recibo (FR), factura de adiantamento (FA), factura (FT), recibo (RG) ou nota de crédito (NC). Nasce fechado, com o
 * número da série, e nunca mais muda: só o estado avança. Corrigir ou anular é sempre emitir outro documento.
 *
 * Emite-se pelas três fábricas (emitirFactura, emitirRecibo, emitirNotaCredito), que confirmam tudo antes de gastar um
 * número. O construtor serve também para o ler da base de dados.
 */
export class DocumentoFiscal {
  #tipo;
  #numero;
  #data;
  #estabelecimentoId;
  #contingencia;
  #formacao;
  #emissor;
  #cliente;
  #linhas;
  #documentos;
  #totais;
  #corrige;
  #referencia;
  #natureza;
  #motivo;
  #origem;
  #adiantamento;
  #mes;
  #estado;
  #aviso;
  #erros;

  /**
   * @param {{ tipo: string|TipoDocumentoFiscal, numero: string, data: string, estabelecimentoId: string, contingencia?: boolean, formacao?: boolean,
   *   emissor: { nif: string, nome: string, morada: string }, cliente: ClienteFiscal, linhas?: import('./LinhaFiscal.js').LinhaFiscal[],
   *   documentos?: { numero: string, data: string, totais: TotaisFiscais }[], corrige?: string|null, referencia?: string|null,
   *   natureza?: string|null, motivo?: string|null, origem?: FacturaDeOrigem|null, adiantamento?: string|null, mes?: string|null, estado?: string, aviso?: string|null,
   *   erros?: { codigo: string, descricao: string }[] }} dados
   *   data em aaaa-mm-dd; documentos: num recibo, o que ele paga (uma nota de crédito entra com os totais negativos);
   *   corrige: o número do rejeitado que este substitui; referencia: numa nota de crédito, o número da factura;
   *   origem: a factura em papel, ou perdida numa cópia reposta, que esta regista; adiantamento e mes: na factura-recibo de um
   *   mês pago adiantado, o número da factura de adiantamento e o primeiro dia dele; a nota de crédito que o abate leva só o mês
   */
  constructor({ tipo, numero, data, estabelecimentoId, contingencia = false, formacao = false, emissor, cliente, linhas = [], documentos = [],
    corrige = null, referencia = null, natureza = null, motivo = null, origem = null, adiantamento = null, mes = null,
    estado = 'por_assinar', aviso = null, erros = [] }) {
    this.#tipo = TipoDocumentoFiscal.de(tipo);
    if (!DATA.test(data)) throw new TypeError(`Data do documento inválida: ${data}`);
    if (!(cliente instanceof ClienteFiscal)) throw new TypeError('O documento fiscal precisa de um ClienteFiscal.');
    if (!emissor?.nif || !emissor.nome || !emissor.morada) throw new TypeError('O documento fiscal precisa do NIF, do nome e da morada da escola.');
    if (this.#tipo.recibo ? linhas.length || !documentos.length : documentos.length || !linhas.length) {
      throw regra(this.#tipo.recibo ? 'Um recibo leva as facturas que paga e não leva linhas.' : `Uma ${this.#tipo.nome.toLowerCase()} tem de ter pelo menos uma linha.`);
    }
    if (this.#tipo.credito) {
      if (!referencia || !NATUREZAS.includes(natureza)) throw new TypeError('Uma nota de crédito indica a factura e se a anula ou rectifica.');
      if (!motivo || motivo.length > MOTIVO_MAXIMO) throw regra(`Indique o motivo da nota de crédito, até ${MOTIVO_MAXIMO} caracteres.`);
    } else if (referencia || natureza || motivo) throw new TypeError(`Um documento ${this.#tipo} não rectifica outro.`);
    if (linhas.some((l) => (l.ordemOriginal !== null) !== this.#tipo.credito)) {
      throw regra('As linhas de uma nota de crédito vêm da factura, e uma factura não leva linhas de nota de crédito.');
    }
    if (origem && !this.#tipo.factura) throw new TypeError('Só uma factura regista outra que já existia em papel.');
    if (origem && origem.data > data) throw regra(`A data da ${origem} não pode ser futura.`);
    if (adiantamento && (this.#tipo !== TipoDocumentoFiscal.FR || !mes)) throw new TypeError('Só uma factura-recibo factura um mês pago adiantado, e diz qual.');
    if (mes && (!MES.test(mes) || !(adiantamento || natureza === 'rectificacao'))) throw new TypeError(`Mês do adiantamento inválido: ${mes}`);
    this.#totais = TotaisFiscais.somar((this.#tipo.recibo ? documentos : linhas).map((x) => x.totais));
    // A AGT recusa um documento em que nada se factura (por exemplo, uma propina com 100% de desconto)
    if (!this.#totais.liquido.positivo) throw regra('Não há nada a facturar: o total tem de ser maior do que zero.');
    this.#numero = numero;
    this.#data = data;
    this.#estabelecimentoId = estabelecimentoId;
    this.#contingencia = contingencia;
    this.#formacao = formacao;
    this.#emissor = Object.freeze({ nif: emissor.nif, nome: emissor.nome, morada: emissor.morada });
    this.#cliente = cliente;
    this.#linhas = Object.freeze([...linhas]);
    this.#documentos = Object.freeze(documentos.map((d) => Object.freeze({ numero: d.numero, data: d.data, totais: d.totais })));
    this.#corrige = corrige;
    this.#referencia = referencia;
    this.#natureza = natureza;
    this.#motivo = motivo;
    this.#origem = origem;
    this.#adiantamento = adiantamento;
    this.#mes = mes;
    this.#estado = EstadoDocumentoFiscal.de(estado);
    this.#aviso = aviso;
    this.#erros = Object.freeze(erros.map((e) => Object.freeze({ codigo: e.codigo, descricao: e.descricao })));
  }

  /**
   * O documento tal como está na base de dados, para lhe passar uma nota de crédito ou o substituir. As contas fazem-se outra
   * vez e têm de dar o que lá está.
   * @param {Record<string, any> & { linhas: Record<string, any>[] }} d as colunas em texto (ConsultasIntegridadeFiscal.documento)
   */
  static daLinha(d) {
    const documento = new DocumentoFiscal({ tipo: d.tipo, numero: d.numero, data: d.data, estabelecimentoId: d.estabelecimento_id,
      contingencia: d.contingencia === 'true', formacao: d.formacao === 'true', emissor: { nif: d.emissor_nif, nome: d.emissor_nome, morada: d.emissor_morada },
      cliente: new ClienteFiscal({ nome: d.cliente_nome, morada: d.cliente_morada, nif: d.cliente_nif }), linhas: d.linhas.map((l) => LinhaFiscal.daLinha(l)),
      corrige: d.corrige_numero, referencia: d.referencia_numero, natureza: d.natureza, motivo: d.motivo, origem: FacturaDeOrigem.daLinha(d),
      adiantamento: d.adiantamento_numero, mes: d.mes,
      estado: d.estado });
    const { liquido, imposto } = documento.totais;
    if (liquido.kwanzas !== Number(d.liquido) || imposto.kwanzas !== Number(d.imposto)) throw new Error(`As contas de ${d.numero} não dão o que está gravado.`);
    return documento;
  }

  // ------------------------------------------------------------------ Emitir

  /**
   * Uma factura-recibo, uma factura de adiantamento ou uma factura.
   * @param {{ tipo: string, serie: import('./Serie.js').Serie, data: string, escola: import('./DadosFiscais.js').DadosFiscais,
   *   cliente: ClienteFiscal, linhas: import('./LinhaFiscal.js').LinhaFiscal[], corrige?: DocumentoFiscal|null, origem?: FacturaDeOrigem|null,
   *   adiantamento?: DocumentoFiscal|null, mes?: string|null }} dados
   *   data: a do servidor, em Luanda; corrige: o documento rejeitado pela AGT que este vem substituir; origem: a factura que já existia em papel;
   *   adiantamento e mes: a factura de adiantamento em que se pagou este mês (quem chama passa-lhe a nota de crédito que o abate)
   */
  static emitirFactura({ tipo, serie, data, escola, cliente, linhas, corrige = null, origem = corrige?.origem ?? null, adiantamento = null, mes = corrige?.mes ?? null }) {
    if (!TipoDocumentoFiscal.de(tipo).factura) throw new TypeError(`${tipo} não é uma factura.`);
    if (adiantamento) {
      if (adiantamento.tipo !== TipoDocumentoFiscal.FA) throw new TypeError(`${adiantamento.numero} não é uma factura de adiantamento.`);
      adiantamento.#exigirAntesDe(data);
      adiantamento.#exigirDaEscola(escola);
    }
    return DocumentoFiscal.#emitir({ tipo, serie, data, escola, cliente, linhas, corrige, origem, adiantamento: adiantamento?.numero ?? corrige?.adiantamento ?? null, mes });
  }

  /**
   * O recibo de uma ou mais facturas (FT) do mesmo cliente, pagas por inteiro. As notas de crédito já passadas sobre elas
   * abatem no recibo: quem chama traz todas.
   * @param {{ serie: import('./Serie.js').Serie, data: string, escola: import('./DadosFiscais.js').DadosFiscais, facturas: DocumentoFiscal[],
   *   notasCredito?: DocumentoFiscal[], corrige?: DocumentoFiscal|null }} dados
   */
  static emitirRecibo({ serie, data, escola, facturas, notasCredito = [], corrige = null }) {
    if (!facturas.length) throw regra('Um recibo tem de ter pelo menos uma factura.');
    const pagos = [...facturas, ...notasCredito];
    if (new Set(pagos.map((d) => d.numero)).size !== pagos.length) throw regra('A mesma factura não pode entrar duas vezes no recibo.');
    const [{ cliente }] = facturas;
    for (const f of facturas) {
      if (f.tipo !== TipoDocumentoFiscal.FT) throw regra(`Só uma factura (FT) leva recibo, e ${f.numero} não é.`);
      if (!cliente.mesmoQue(f.cliente)) throw regra('Um recibo só junta facturas do mesmo cliente.');
    }
    for (const n of notasCredito) {
      if (!n.tipo.credito || !facturas.some((f) => f.numero === n.referencia)) throw regra(`${n.numero} não é uma nota de crédito destas facturas.`);
    }
    for (const d of pagos) {
      if (!d.estado.activo) throw conflito(`${d.numero} está ${d.estado.nome} e não pode entrar no recibo.`);
      d.#exigirAntesDe(data);
      d.#exigirDaEscola(escola);
    }
    return DocumentoFiscal.#emitir({ tipo: TipoDocumentoFiscal.RG, serie, data, escola, cliente, corrige,
      documentos: pagos.map((d) => ({ numero: d.numero, data: d.data, totais: d.tipo.credito ? d.totais.simetrico() : d.totais })) });
  }

  /**
   * Uma nota de crédito sobre uma factura válida. Sem «partes», anula-a: leva o que falta devolver, seja a factura toda ou o que
   * as notas anteriores deixaram, que a AGT já tem de ter dado por válidas. Com partes, rectifica para menos.
   * O limite conta-se linha a linha, somando as notas anteriores, no líquido (é o que a AGT confere) e no total com IVA.
   * @param {{ serie: import('./Serie.js').Serie, data: string, escola: import('./DadosFiscais.js').DadosFiscais, original: DocumentoFiscal,
   *   motivo: string, partes?: { ordem: number, quantidade?: number, preco?: import('../partilhado/Dinheiro.js').Dinheiro }[]|null, anteriores?: DocumentoFiscal[],
   *   corrige?: DocumentoFiscal|null, mes?: string|null }} dados
   *   mes: numa factura de adiantamento, o que se abate por já ter a sua factura;
   *   ordem: a posição da linha na factura, a contar de 1; preco: quanto se devolve por unidade, com IVA; anteriores: todas as notas de crédito já passadas sobre a factura
   */
  static emitirNotaCredito({ serie, data, escola, original, motivo, partes = null, anteriores = [], corrige = null, mes = corrige?.mes ?? null }) {
    if (!original.tipo.factura) throw regra(`Só uma factura leva nota de crédito, e ${original.numero} não é.`);
    if (!original.estado.valido) throw conflito(`${original.numero} está ${original.estado.nome}: só um documento válido na AGT leva nota de crédito.`);
    original.#exigirAntesDe(data);
    original.#exigirDaEscola(escola);
    if (anteriores.some((n) => n.referencia !== original.numero)) throw new TypeError('Há uma nota de crédito que não é desta factura.');
    // Uma nota rejeitada pela AGT não existe para efeitos fiscais
    const contam = anteriores.filter((n) => n.estado.activo);
    const porDecidir = contam.find((n) => !n.estado.valido);
    if (!partes && porDecidir) {
      throw conflito(`${original.numero} tem a nota de crédito ${porDecidir.numero}, que ainda espera pela AGT. Só se anula o resto depois da resposta dela: tente mais tarde.`);
    }
    const devolver = partes ?? original.resto(contam);
    if (!devolver.length) throw conflito(`${original.numero} já foi toda devolvida.`);
    if (corrige && corrige.referencia !== original.numero) throw regra(`${corrige.numero} não é uma nota de crédito desta factura.`);

    const linhas = devolver.map(({ ordem, ...parte }) => {
      const linha = original.linhas[ordem - 1];
      if (!linha) throw new TypeError(`A factura ${original.numero} não tem a linha ${ordem}.`);
      return linha.paraCredito(ordem, parte);
    });
    original.linhas.forEach((linha, i) => {
      const devolvido = [...contam.flatMap((n) => n.linhas), ...linhas].filter((l) => l.ordemOriginal === i + 1).map((l) => l.totais);
      const { liquido, total } = TotaisFiscais.somar(devolvido);
      if (liquido.centimos > linha.totais.liquido.centimos || total.centimos > linha.totais.total.centimos) {
        throw regra(`As notas de crédito não podem devolver mais do que a linha «${linha.descricao}» tem na factura.`);
      }
    });
    return DocumentoFiscal.#emitir({ tipo: TipoDocumentoFiscal.NC, serie, data, escola, cliente: original.cliente, linhas, corrige,
      referencia: original.numero, natureza: partes ? 'rectificacao' : 'anulacao', motivo: String(motivo ?? '').trim(), mes });
  }

  static #emitir({ tipo, serie, data, escola, cliente, corrige, ...resto }) {
    if (corrige) {
      if (!corrige.estado.rejeitado) throw conflito(`${corrige.numero} está ${corrige.estado.nome}: só se substitui um documento rejeitado pela AGT.`);
      if (corrige.tipo !== TipoDocumentoFiscal.de(tipo)) throw regra(`${corrige.numero} só se substitui por um documento do mesmo tipo.`);
      corrige.#exigirAntesDe(data);
      corrige.#exigirDaEscola(escola);
    }
    if (serie.recuperacao !== Boolean(resto.origem)) {
      throw new TypeError(`A série ${serie.codigo} ${serie.recuperacao ? 'só' : 'não'} serve para facturas que já existiam em papel.`);
    }
    serie.exigirQueSirva(tipo, data);
    const documento = new DocumentoFiscal({ ...resto, tipo, numero: serie.proximoNumero, data, cliente, estabelecimentoId: serie.estabelecimentoId,
      contingencia: serie.contingencia, formacao: serie.formacao, emissor: escola.emissor, corrige: corrige?.numero ?? null });
    serie.atribuirNumero(tipo, data); // só agora: um documento recusado não gasta número
    return documento;
  }

  #exigirAntesDe(data) {
    if (this.#data > data) throw regra(`A data não pode ser anterior à de ${this.#numero} (${this.#data}).`);
  }

  /** O que ainda se pode devolver de cada linha, com IVA, depois das notas de crédito que contam. @param {DocumentoFiscal[]} notas @returns {import('../partilhado/Dinheiro.js').Dinheiro[]} */
  porDevolver(notas) {
    const linhas = notas.filter((n) => n.referencia === this.#numero && n.estado.activo).flatMap((n) => n.linhas);
    return this.#linhas.map((linha, i) => linhas.filter((l) => l.ordemOriginal === i + 1).reduce((s, l) => s.mais(l.totais.total.vezes(-1)), linha.totais.total));
  }

  /**
   * O que falta devolver, na forma que emitirNotaCredito recebe: as linhas intactas tal como estão, e nas outras quanto.
   * @param {DocumentoFiscal[]} notas @returns {{ ordem: number, preco?: import('../partilhado/Dinheiro.js').Dinheiro }[]}
   */
  resto(notas) {
    return this.porDevolver(notas).flatMap((falta, i) => {
      if (!falta.positivo) return [];
      return [falta.igual(this.#linhas[i].totais.total) ? { ordem: i + 1 } : { ordem: i + 1, preco: falta }];
    });
  }

  #exigirDaEscola(escola) {
    if (this.#emissor.nif !== escola.emissor.nif) throw regra(`${this.#numero} foi emitido com outro NIF.`);
  }

  // ------------------------------------------------------------------ Ler

  get tipo() { return this.#tipo; }
  get numero() { return this.#numero; }
  get data() { return this.#data; }
  get estabelecimentoId() { return this.#estabelecimentoId; }
  /** Emitido numa série de contingência, sem ligação à AGT. */
  get contingencia() { return this.#contingencia; }
  /** Emitido numa série de formação: serve só para aprender e não é uma factura. */
  get formacao() { return this.#formacao; }
  get emissor() { return this.#emissor; }
  get cliente() { return this.#cliente; }
  get linhas() { return this.#linhas; }
  /** Num recibo, os documentos que ele paga. */
  get documentos() { return this.#documentos; }
  get totais() { return this.#totais; }
  /** O número do documento rejeitado que este substitui. */
  get corrige() { return this.#corrige; }
  /** Numa nota de crédito, o número da factura. */
  get referencia() { return this.#referencia; }
  /** Numa nota de crédito: 'anulacao' ou 'rectificacao'. */
  get natureza() { return this.#natureza; }
  get motivo() { return this.#motivo; }
  /** A factura em papel, ou perdida numa cópia reposta, que esta regista. */
  get origem() { return this.#origem; }
  /** Na factura-recibo de um mês pago adiantado, o número da factura de adiantamento. */
  get adiantamento() { return this.#adiantamento; }
  /** O mês que esta factura-recibo factura, ou que esta nota de crédito abate, no primeiro dia (aaaa-mm-01). */
  get mes() { return this.#mes; }
  get estado() { return this.#estado; }
  /** O aviso da AGT num documento válido com penalização. */
  get aviso() { return this.#aviso; }
  /** Os erros com que a AGT o rejeitou, com a descrição que ela deu. */
  get erros() { return this.#erros; }

  /** As colunas do documento, sem as linhas nem as ligações a outros registos (que só o repositório conhece). */
  paraLinha() {
    return { numero: this.#numero, tipo: this.#tipo.codigo, data: this.#data, estabelecimento_id: this.#estabelecimentoId,
      contingencia: this.#contingencia, formacao: this.#formacao, emissor_nif: this.#emissor.nif, emissor_nome: this.#emissor.nome,
      emissor_morada: this.#emissor.morada, cliente_nome: this.#cliente.nome, cliente_morada: this.#cliente.morada, cliente_nif: this.#cliente.nif,
      liquido: this.#totais.liquido.kwanzas, imposto: this.#totais.imposto.kwanzas, total: this.#totais.total.kwanzas, estado: this.#estado.valor, mes: this.#mes,
      ...(this.#origem?.paraLinha() ?? {}) };
  }

  // ------------------------------------------------------------------ Estado

  assinar() { this.#estado = this.#estado.assinar(); return this.#estado; }
  /** A AGT recebeu o pedido. */
  enviar() { this.#estado = this.#estado.enviar(); return this.#estado; }
  /** Falta resolver a chave ou a série da escola; o documento está bem. */
  parar() { this.#estado = this.#estado.parar(); return this.#estado; }
  retomar() { this.#estado = this.#estado.retomar(); return this.#estado; }

  /** @param {{ aviso?: string|null }} [resposta] aviso: só se a AGT o validou com penalização */
  validar({ aviso = null } = {}) {
    this.#estado = this.#estado.validar();
    this.#aviso = aviso;
    return this.#estado;
  }

  /** @param {{ codigo: string, descricao: string }[]} erros os que a AGT devolveu */
  rejeitar(erros) {
    if (!erros?.length) throw new TypeError('Um documento rejeitado guarda os erros que a AGT devolveu.');
    this.#estado = this.#estado.rejeitar();
    this.#erros = Object.freeze(erros.map((e) => Object.freeze({ codigo: e.codigo, descricao: e.descricao })));
    return this.#estado;
  }

  /**
   * Só uma nota de crédito que o anule todo, já válida na AGT: se ela for rejeitada, este documento continua a valer.
   * @param {DocumentoFiscal} nota
   */
  anular(nota) {
    if (nota.natureza !== 'anulacao' || nota.referencia !== this.#numero) throw regra(`${nota.numero} não anula ${this.#numero}.`);
    if (!nota.estado.valido) throw conflito(`A nota de crédito ${nota.numero} ainda não é válida na AGT.`);
    this.#estado = this.#estado.anular();
    return this.#estado;
  }
}
