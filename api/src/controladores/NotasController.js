import { casosDeUsoNotas } from '../aplicacao/notas/index.js';
import { ApresentadorNotas } from '../vistas/notas/ApresentadorNotas.js';
import { ApresentadorPauta } from '../vistas/notas/ApresentadorPauta.js';
import { pautaPdf } from '../aplicacao/documentos/index.js';

/**
 * Controller das notas e pautas (fase 2 da arquitectura-alvo): lê o pedido já validado (req.dados), chama
 * o caso de uso e escolhe a vista (JSON, CSV ou PDF). Sem regras de negócio. Os métodos são funções de
 * seta para poderem ser passados directamente ao Express.
 */
export class NotasController {
  #casos;
  #pdf;

  /**
   * @param {{ casosDeUso?: (ligacao: any) => ReturnType<typeof casosDeUsoNotas>, pdf?: typeof pautaPdf }} [dependencias]
   */
  constructor({ casosDeUso = casosDeUsoNotas, pdf = pautaPdf } = {}) {
    this.#casos = casosDeUso;
    this.#pdf = pdf;
  }

  obter = async (req, res) => {
    const { params, query } = req.dados;
    const grelha = await this.#casos(req.bd).obterGrelha.executar(req.utilizador,
      { turmaId: params.id, disciplinaId: params.disciplinaId, trimestre: query.trimestre });
    res.json(ApresentadorNotas.grelha(grelha));
  };

  lancar = async (req, res) => {
    const { params, query, body } = req.dados;
    const grelha = await this.#casos(req.bd).lancarNotas.executar(req.utilizador, {
      turmaId: params.id, disciplinaId: params.disciplinaId, trimestre: query.trimestre, itens: body, justificacao: query.justificacao,
      versao: query.versao,
    });
    res.json(ApresentadorNotas.grelha(grelha));
  };

  exames = async (req, res) => {
    const { params, query, body } = req.dados;
    const resultados = await this.#casos(req.bd).lancarExames.executar(req.utilizador,
      { turmaId: params.id, disciplinaId: params.disciplinaId, itens: body, justificacao: query.justificacao });
    res.json(ApresentadorNotas.resultados(resultados));
  };

  descritivas = async (req, res) => {
    const { params, query, body } = req.dados;
    res.json(await this.#casos(req.bd).lancarDescritivas.executar(req.utilizador,
      { turmaId: params.id, trimestre: query.trimestre, itens: body, justificacao: query.justificacao }));
  };

  publicar = async (req, res) => {
    const { params } = req.dados;
    res.json(await this.#casos(req.bd).publicarTrimestre.executar(req.utilizador, { turmaId: params.id, trimestre: params.n }));
  };

  publicarVarias = async (req, res) => {
    const { params, body } = req.dados;
    res.json(await this.#casos(req.bd).publicarVariasTurmas.executar(req.utilizador, { turmas: body.turmas, trimestre: params.n }));
  };

  corrigir = async (req, res) => {
    const { params, body } = req.dados;
    const r = await this.#casos(req.bd).corrigirNota.executar(req.utilizador, { notaId: params.id, ...body });
    res.json(ApresentadorNotas.correccao(r));
  };

  pautaTrimestral = async (req, res) => {
    const { params, query } = req.dados;
    if (query.formato === 'pdf') {
      return enviarPdf(res, `pauta-${params.n}-trimestre.pdf`, await this.#pdf(req.bd, req.utilizador, params.id, params.n));
    }
    const pauta = await this.#casos(req.bd).pautaTrimestral.executar(req.utilizador, { turmaId: params.id, trimestre: params.n });
    res.json(ApresentadorPauta.json(pauta));
  };

  pautaFinal = async (req, res) => {
    const { params, query } = req.dados;
    if (query.formato === 'pdf') return enviarPdf(res, 'pauta-final.pdf', await this.#pdf(req.bd, req.utilizador, params.id));
    const casos = this.#casos(req.bd);
    if (query.formato === 'csv') {
      const pauta = await casos.exportarPautaFinal.executar(req.utilizador, { turmaId: params.id });
      res.type('text/csv; charset=utf-8').attachment(`pauta-final-${params.id}.csv`).send(ApresentadorPauta.csv(pauta));
      return;
    }
    res.json(ApresentadorPauta.json(await casos.pautaFinal.executar(req.utilizador, { turmaId: params.id })));
  };
}

function enviarPdf(res, nome, buffer) {
  res.type('application/pdf').attachment(nome).send(buffer);
}
