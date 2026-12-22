import { casosDeUsoDocumentos } from '../aplicacao/documentos/index.js';
import { casosDeUsoConselho } from '../aplicacao/conselho/index.js';
import { verificarDocumento } from '../aplicacao/documentos/Verificar.js';

/** Envia um PDF como ficheiro para descarregar. */
const enviarPdf = (res, nome, buffer) => res.type('application/pdf').attachment(nome).send(buffer);

/**
 * Controller dos documentos oficiais (Fase 3): lê o pedido validado, chama o caso de uso e responde com o
 * mesmo JSON ou PDF de antes. Sem regras nem SQL (responsabilidade única).
 */
export class DocumentosController {
  #casos;
  #conselho;
  #verificar;

  /**
   * @param {{ casosDeUso?: typeof casosDeUsoDocumentos, conselho?: typeof casosDeUsoConselho,
   *   verificar?: typeof verificarDocumento }} [dependencias]
   */
  constructor({ casosDeUso = casosDeUsoDocumentos, conselho = casosDeUsoConselho, verificar = verificarDocumento } = {}) {
    this.#casos = casosDeUso;
    this.#conselho = conselho;
    this.#verificar = verificar;
  }

  /** Página pública de verificação: sem sessão. */
  verificar = async (req, res) => { res.json(await this.#verificar(req.bd).executar(req.dados.params.codigo)); };

  miniPauta = async (req, res) => {
    const { params, query } = req.dados;
    enviarPdf(res, `mini-pauta-${query.trimestre}-trimestre.pdf`,
      await this.#casos(req.bd).miniPauta.executar(req.utilizador, params.id, params.disciplinaId, query.trimestre));
  };

  miniPautaFinal = async (req, res) => {
    const { params } = req.dados;
    enviarPdf(res, 'mini-pauta-final.pdf',
      await this.#conselho(req.bd).miniPautaModeloPdf.executar(req.utilizador, params.id, params.disciplinaId));
  };

  termo = async (req, res) => {
    enviarPdf(res, 'termo-frequencia-aproveitamento.pdf',
      await this.#casos(req.bd).termo.executar(req.utilizador, req.dados.params.id, req.dados.query));
  };

  termoExame = async (req, res) => {
    enviarPdf(res, 'termo-exame.pdf', await this.#casos(req.bd).termoExame.executar(req.utilizador, req.dados.params.id, req.dados.query));
  };

  /** Lista dos finalistas para o pedido dos diplomas (JSON ou PDF). */
  finalistas = async (req, res) => {
    const r = await this.#casos(req.bd).finalistas.executar(req.utilizador, req.dados.params.id, req.dados.query);
    if (r instanceof Uint8Array) enviarPdf(res, 'finalistas-diplomas.pdf', r);
    else res.json(r);
  };

  previa = async (req, res) => {
    res.json(await this.#casos(req.bd).previaCertificado.executar(req.utilizador, req.dados.params.id, req.dados.query.ciclo));
  };

  emitir = async (req, res) => {
    res.status(201).json(await this.#casos(req.bd).emitirCertificado.executar(req.utilizador, req.dados.params.id, req.dados.body));
  };

  declaracao = async (req, res) => {
    res.status(201).json(await this.#casos(req.bd).emitirDeclaracao.executar(req.utilizador, req.dados.params.id, req.dados.body));
  };

  listar = async (req, res) => { res.json(await this.#casos(req.bd).listar.executar(req.utilizador, req.dados.params.id)); };

  pdf = async (req, res) => {
    const r = await this.#casos(req.bd).pdf.executar(req.utilizador, req.dados.params.id);
    enviarPdf(res, r.nome, r.pdf);
  };
}
