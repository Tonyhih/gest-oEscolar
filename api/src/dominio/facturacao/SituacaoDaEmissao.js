import { conflito } from '../partilhado/erros.js';

const HORA = 60 * 60 * 1000;
const DIA = 24 * HORA;

/** Ao fim de quanto tempo sem a AGT receber facturas se passa a emitir em contingência. Um soluço da rede não conta. */
const CONTINGENCIA_HORAS = 1;
/** Mais de 60 dias sem comunicar param a emissão (Decreto Presidencial 71/25, artigo 17.º, n.º 5). Antes disso, avisa-se. */
const LIMITE_DIAS = 60;
const AVISO_DIAS = 30;
const AVISO_GRAVE_DIAS = 50;

const IMPEDIMENTOS = {
  emissao_parada: 'A emissão está parada: a verificação das facturas encontrou uma alteração. Fale com a administração do PJschool.',
  reposicao: 'A emissão está fechada: foi reposta uma cópia da base de dados, e falta a AGT confirmar o último número de cada série.',
  sem_comunicacao: 'A emissão está parada: há mais de 60 dias que as facturas desta escola não chegam à AGT, e a lei não deixa emitir mais até lá chegarem.',
};

/**
 * Se uma escola pode emitir agora, e se é em contingência. Junta o que o módulo sabe dela: a última verificação das facturas,
 * uma cópia reposta por confirmar e há quanto tempo a AGT não responde. Só conta como falha haver facturas à espera: uma
 * escola que não emitiu nada nas férias não está sem comunicar. Value Object imutável.
 */
export class SituacaoDaEmissao {
  static get LIMITE_DIAS() { return LIMITE_DIAS; }

  #ultimaEntrega;
  #integra;
  #reposicao;
  #semResposta;
  #semEntrega;
  #contingenciaAberta;

  /**
   * @param {{ agora: Date, integra?: boolean, reposicao?: boolean, semRespostaDesde?: Date|null, semEntregaDesde?: Date|null, contingenciaAberta?: boolean, ultimaEntrega?: string|null }} dados
   *   semRespostaDesde: desde quando há facturas à espera e a AGT não responde a nada; semEntregaDesde: desde quando não recebe facturas;
   *   ultimaEntrega: a hora da última, tal como a base a diz, para se saber se entretanto houve outra
   */
  constructor({ agora, integra = true, reposicao = false, semRespostaDesde = null, semEntregaDesde = null, contingenciaAberta = false, ultimaEntrega = null }) {
    const ha = (desde) => (desde ? Math.max(0, agora.getTime() - desde.getTime()) : 0);
    this.#ultimaEntrega = ultimaEntrega;
    this.#integra = integra;
    this.#reposicao = reposicao;
    this.#semResposta = ha(semRespostaDesde);
    this.#semEntrega = ha(semEntregaDesde);
    this.#contingenciaAberta = contingenciaAberta;
    Object.freeze(this);
  }

  static daLinha(l) {
    return new SituacaoDaEmissao({ agora: l.agora, integra: l.integra, reposicao: l.reposicao, semRespostaDesde: l.sem_resposta_desde,
      semEntregaDesde: l.sem_entrega_desde, contingenciaAberta: l.contingencia_aberta, ultimaEntrega: l.ultima_entrega });
  }

  /** A última entrega que a AGT tinha recebido quando isto se viu. */
  get ultimaEntrega() { return this.#ultimaEntrega; }

  /** Porque é que não se pode emitir: 'emissao_parada', 'reposicao', 'sem_comunicacao', ou null. */
  get impedimento() {
    if (!this.#integra) return 'emissao_parada';
    if (this.#reposicao) return 'reposicao';
    return this.#semResposta > LIMITE_DIAS * DIA ? 'sem_comunicacao' : null;
  }

  exigirAberta() { SituacaoDaEmissao.exigirSemImpedimento(this); }

  /** @param {{ impedimento: string|null }} situacao */
  static exigirSemImpedimento({ impedimento }) {
    if (impedimento) throw conflito(IMPEDIMENTOS[impedimento]);
  }

  /** A AGT não está a receber facturas: o que se emite sai na série de contingência, e segue quando ela voltar. */
  get contingencia() { return this.#contingenciaAberta || this.contingenciaPorRegistar; }

  /**
   * A contingência começa agora. Se já estava aberta não se volta a registar: a AGT pode ter voltado neste instante, e
   * abria-se uma segunda sem razão.
   */
  get contingenciaPorRegistar() { return !this.#contingenciaAberta && this.#semEntrega >= CONTINGENCIA_HORAS * HORA; }

  /** Dias inteiros sem resposta da AGT, com facturas à espera. */
  get diasSemComunicar() { return Math.floor(this.#semResposta / DIA); }

  /** 'aviso' aos 30 dias, 'grave' aos 50, 'bloqueio' depois dos 60; null antes. */
  get nivel() {
    if (this.#semResposta > LIMITE_DIAS * DIA) return 'bloqueio';
    if (this.diasSemComunicar >= AVISO_GRAVE_DIAS) return 'grave';
    return this.diasSemComunicar >= AVISO_DIAS ? 'aviso' : null;
  }
}
