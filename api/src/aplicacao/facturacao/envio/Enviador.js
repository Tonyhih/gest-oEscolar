import { setTimeout as esperar } from 'node:timers/promises';
import { marcaDoDocumento } from '../../../repositorios/RepositorioChavesFiscais.js';
import { relatarVerificacao } from '../relatarVerificacao.js';

const SEGUNDO = 1000;
const MINUTO = 60 * SEGUNDO;
const HORA = 60 * MINUTO;

const EM_PARALELO = 4;                    // envios ao mesmo tempo: uma resposta lenta não atrasa as outras escolas
const DEPOIS_DE_UM_ERRO = MINUTO;         // não se insiste logo no que falhou
const DEPOIS_DE_ALTERADO = HORA;          // um documento alterado: só alguém o resolve
const ALARME_HORAS = 2;                   // a AGT penaliza o que lhe chega mais de 24 horas depois
const ALARME_GRAVE_HORAS = 12;
const DIAS_POR_VEZ = 200;                 // da conferência com a AGT
const ADIANTAMENTOS_POR_VEZ = 200;        // no começo do mês há um por cada família que pagou adiantado

/**
 * O trabalho do enviador, sem parar: assina o que está por assinar, prepara e entrega os envios, pergunta os resultados,
 * verifica as facturas todos os dias e avisa quando alguma está a demorar. Também pede as séries que faltam, confirma os números
 * depois de se repor uma cópia da base, compara o que a AGT tem com o que nós temos e factura os meses pagos adiantados quando começam. Cada coisa anda ao seu ritmo: a AGT em baixo não
 * atrasa as assinaturas, de que depende o PDF.
 *
 * Não guarda nada importante em memória: pode cair a qualquer momento e outro continua. Podem correr dois ao mesmo tempo.
 *
 * Os registos levam o código da escola, os números das facturas e os códigos de erro. Nunca nomes, NIF, valores ou chaves.
 */
export class Enviador {
  #fila;
  #assinar;
  #preparar;
  #tratar;
  #verificar;
  #pedirSeries;
  #confirmarReposicao;
  #conferir;
  #facturarMeses;
  #registo;
  #agora;
  /** Até quando não se volta ao que falhou: assinar uma escola, preparar os envios de um NIF, tratar de um envio. @type {Map<string, number>} */
  #castigo = new Map();
  /** Os documentos alterados que já se viram, e até quando se deixam de fora. @type {Map<string, number>} */
  #alterados = new Map();

  /**
   * @param {{
   *   fila: { porAssinar: (excepto: string[]) => Promise<any[]>, porPreparar: (excepto: string[]) => Promise<any[]>, porTratar: (limite: number) => Promise<any[]>, atrasados: (horas: number) => Promise<any[]>,
   *     porPedirSeries: () => Promise<any[]>, porConfirmar: () => Promise<any[]>, porConferir: (limite: number) => Promise<any[]>,
   *     porRegularizar: (limite: number) => Promise<any[]> },
   *   assinar: (escolaId: string, excepto: string[]) => Promise<{ assinados: number, alterados: string[] }>,
   *   preparar: (escolaId: string, dados: any) => Promise<{ envioId: string|null, documentos: number, alterados: string[] }>,
   *   tratar: (escolaId: string, envioId: string) => Promise<{ estado: string, avisos: string[] }|null>,
   *   verificar: () => Promise<any[]>,
   *   pedirSeries: (escolaId: string) => Promise<{ concedidas: string[], avisos: string[] }>,
   *   confirmarReposicao: (escolaId: string) => Promise<{ avisos: string[] }|null>,
   *   conferir: (escolaId: string, pedido: any) => Promise<{ novas: number, fechou: boolean }>,
   *   facturarMeses: (escolaId: string, facturaId: string) => Promise<{ factura: string }[]>,
   *   registo?: { log: (texto: string) => void, warn: (texto: string) => void, error: (texto: string) => void }, agora?: () => number }} dependencias
   */
  constructor({ fila, assinar, preparar, tratar, verificar, pedirSeries, confirmarReposicao, conferir, facturarMeses, registo = console, agora = Date.now }) {
    this.#fila = fila;
    this.#assinar = assinar;
    this.#preparar = preparar;
    this.#tratar = tratar;
    this.#verificar = verificar;
    this.#pedirSeries = pedirSeries;
    this.#confirmarReposicao = confirmarReposicao;
    this.#conferir = conferir;
    this.#facturarMeses = facturarMeses;
    this.#registo = registo;
    this.#agora = agora;
  }

  /**
   * Trabalha até o sinal o mandar parar, e acaba o que tiver em mãos.
   * @param {AbortSignal} sinal
   * @param {{ pausa?: number }} [opcoes] pausa: quanto descansa quando não há nada para fazer, em milissegundos
   */
  async correr(sinal, { pausa = 500 } = {}) {
    await Promise.all([
      this.#ciclo(sinal, 'assinar', () => this.assinar(), pausa),
      this.#ciclo(sinal, 'enviar', () => this.enviar(), pausa),
      this.#ciclo(sinal, 'verificar as facturas', () => this.verificar(), 5 * MINUTO, HORA),
      this.#ciclo(sinal, 'tratar das séries', () => this.tratarDasSeries(), MINUTO),
      this.#ciclo(sinal, 'comparar com a AGT', () => this.conferir(), 5 * MINUTO),
      this.#ciclo(sinal, 'facturar os meses adiantados', () => this.facturarMeses(), HORA),
      this.#ciclo(sinal, 'procurar facturas atrasadas', () => this.avisar(), HORA),
    ]);
  }

  /** Uma passagem pelas assinaturas. @returns {Promise<number>} quantas fez */
  async assinar() {
    let feitas = 0;
    for (const { id, codigo } of await this.#fila.porAssinar(this.#excepto())) {
      feitas += await this.#tentar('assinar', codigo, id, async () => {
        const { assinados, alterados } = await this.#assinar(id, this.#excepto());
        this.#encontrouAlterados(id, codigo, alterados);
        return assinados;
      });
    }
    return feitas;
  }

  /** Uma passagem pelos envios: prepara os que faltam e dá um passo aos que estão na hora. @returns {Promise<number>} quantos */
  async enviar() {
    let feitos = 0;
    for (const { escola_id: id, codigo, nif, ambiente } of await this.#fila.porPreparar(this.#excepto())) {
      feitos += await this.#tentar('preparar um envio', codigo, `${id} ${nif} ${ambiente}`, async () => {
        const { envioId, alterados } = await this.#preparar(id, { nif, ambiente, excepto: this.#excepto() });
        this.#encontrouAlterados(id, codigo, alterados);
        return envioId ? 1 : 0;
      });
    }
    const porTratar = await this.#fila.porTratar(EM_PARALELO);
    const tratados = await Promise.all(porTratar.map(({ id: envioId, escola_id: id, codigo }) => this.#tentar('tratar de um envio', codigo, envioId, async () => {
      const r = await this.#tratar(id, envioId);
      for (const aviso of r?.avisos ?? []) this.#registo.warn(`${codigo}: ${aviso}.`);
      return r ? 1 : 0;
    })));
    return feitos + tratados.reduce((a, b) => a + b, 0);
  }

  /** Verifica as escolas que ainda não foram verificadas hoje. */
  async verificar() {
    const resultados = await this.#verificar();
    for (const { problema, texto } of relatarVerificacao(resultados)) this.#registo[problema ? 'error' : 'log'](`Verificação das facturas: ${texto}`);
    const falhou = resultados.filter((r) => r.erro).length;
    if (falhou) throw new Error(`${falhou} escola(s) por verificar`);
    return 0;
  }

  /** Confirma os números depois de uma reposição e pede as séries que faltam. @returns {Promise<number>} quantas séries novas */
  async tratarDasSeries() {
    for (const { id, codigo } of await this.#fila.porConfirmar()) {
      await this.#tentar('confirmar a reposição de uma cópia', codigo, id, async () => {
        for (const aviso of (await this.#confirmarReposicao(id))?.avisos ?? []) this.#registo.warn(`${codigo}: ${aviso}.`);
        return 0;
      });
    }
    let novas = 0;
    for (const { id, codigo } of await this.#fila.porPedirSeries()) {
      novas += await this.#tentar('pedir as séries', codigo, id, async () => {
        const { concedidas, avisos } = await this.#pedirSeries(id);
        for (const aviso of avisos) this.#registo.warn(`${codigo}: ${aviso}.`);
        if (concedidas.length) this.#registo.log(`${codigo}: a AGT deu ${concedidas.length} série(s): ${concedidas.join(', ')}.`);
        return concedidas.length;
      });
    }
    return novas;
  }

  /** Compara com a AGT os dias que faltam. Se ela não responder a uma escola, passa às outras. @returns {Promise<number>} quantos dias comparou */
  async conferir() {
    let feitos = 0;
    for (const { id, codigo, ...pedido } of await this.#fila.porConferir(DIAS_POR_VEZ)) {
      feitos += await this.#tentar('comparar as facturas com a AGT', codigo, id, async () => {
        const { novas, fechou } = await this.#conferir(id, pedido);
        if (fechou) this.#registo.error(`URGENTE. ${codigo}: a AGT tem números que o PJschool ainda ia dar. A emissão está fechada até se confirmarem.`);
        else if (novas) this.#registo.warn(`${codigo}: ${novas} diferença(s) com a AGT nas facturas de ${pedido.dia}.`);
        return 1;
      });
    }
    return feitos;
  }

  /** Factura os meses pagos adiantados que já começaram. @returns {Promise<number>} quantos */
  async facturarMeses() {
    let feitos = 0;
    for (const { id, escola_id: escolaId, codigo } of await this.#fila.porRegularizar(ADIANTAMENTOS_POR_VEZ)) {
      feitos += await this.#tentar('facturar os meses de um adiantamento', codigo, id, async () => (await this.#facturarMeses(escolaId, id)).length);
    }
    return feitos;
  }

  /** Diz que facturas estão há demasiado tempo sem chegar ao fim. */
  async avisar() {
    for (const { codigo, estado, documentos, horas } of await this.#fila.atrasados(ALARME_HORAS)) {
      const grave = horas >= ALARME_GRAVE_HORAS;
      this.#registo[grave ? 'error' : 'warn'](`${grave ? 'URGENTE. ' : ''}${codigo}: ${documentos} factura(s) em «${estado}» há ${horas} horas ou mais.`);
    }
    return 0;
  }

  async #ciclo(sinal, nome, fazer, pausa, depoisDeErro = 10 * SEGUNDO) {
    while (!sinal.aborted) {
      let descanso = pausa;
      try {
        if (await fazer()) descanso = 0;
      } catch (erro) {
        this.#registo.error(`Não foi possível ${nome}: ${erro.message}.`);
        descanso = depoisDeErro;
      }
      // Cede sempre a vez, mesmo com trabalho seguido
      await esperar(descanso, undefined, { signal: sinal }).catch(() => {});
    }
  }

  /** O que falhe não pára o resto, e não se insiste nele de meio em meio segundo. */
  async #tentar(tarefa, codigo, alvo, fn) {
    const quem = `${tarefa} ${alvo}`;
    if ((this.#castigo.get(quem) ?? 0) > this.#agora()) return 0;
    this.#castigo.delete(quem);
    try {
      return await fn();
    } catch (erro) {
      this.#castigo.set(quem, this.#agora() + DEPOIS_DE_UM_ERRO);
      this.#registo.error(`${codigo}: não foi possível ${tarefa} (${erro.message}).`);
      return 0;
    }
  }

  #excepto() {
    for (const [marca, ate] of this.#alterados) if (ate <= this.#agora()) this.#alterados.delete(marca);
    return [...this.#alterados.keys()];
  }

  #encontrouAlterados(escolaId, codigo, numeros) {
    for (const numero of numeros) {
      this.#alterados.set(marcaDoDocumento(escolaId, numero), this.#agora() + DEPOIS_DE_ALTERADO);
      this.#registo.error(`URGENTE. ${codigo}: a factura ${numero} foi alterada depois de emitida. Não se assina nem se envia.`);
    }
  }
}
