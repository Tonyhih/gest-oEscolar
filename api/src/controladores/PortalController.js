import { casosDeUsoPortal } from '../aplicacao/portal/index.js';

/** Envia um PDF como ficheiro para descarregar. */
const enviarPdf = (res, nome, buffer) => res.type('application/pdf').attachment(nome).send(buffer);

/**
 * Controller do portal (Fase 3): dar acesso ao portal, educandos, resumo do aluno e boletim. Lê o pedido
 * validado, chama o caso de uso e responde com o mesmo JSON ou PDF de antes (responsabilidade única).
 */
export class PortalController {
  #casos;

  /** @param {{ casosDeUso?: typeof casosDeUsoPortal }} [dependencias] */
  constructor({ casosDeUso = casosDeUsoPortal } = {}) {
    this.#casos = casosDeUso;
  }

  acessoAluno = async (req, res) => {
    res.status(201).json(await this.#casos(req.bd).acessoAluno.executar(req.utilizador, req.dados.params.id, req.dados.body));
  };

  acessoEncarregado = async (req, res) => {
    res.status(201).json(await this.#casos(req.bd).acessoEncarregado.executar(req.utilizador, req.dados.params.id, req.dados.body));
  };

  educandos = async (req, res) => { res.json(await this.#casos(req.bd).educandos.executar(req.utilizador)); };

  resumo = async (req, res) => { res.json(await this.#casos(req.bd).resumo.executar(req.utilizador, req.dados.params.id)); };

  boletim = async (req, res) => {
    const r = await this.#casos(req.bd).boletim.executar(req.utilizador, req.dados.params.id, req.dados.query);
    enviarPdf(res, r.nome, r.pdf);
  };
}
