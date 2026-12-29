import { casosDeUsoFacturacao } from '../aplicacao/facturacao/index.js';

/** Controller da ligação à PJ Facturação (RF122): lê o pedido validado, chama o caso de uso e responde. */
export class FacturacaoController {
  #casos;

  /** @param {{ casosDeUso?: typeof casosDeUsoFacturacao }} [dependencias] */
  constructor({ casosDeUso = casosDeUsoFacturacao } = {}) { this.#casos = casosDeUso; }

  #de(req) { return this.#casos(req.bd, req.app.locals.facturacao); }

  /** Faz e devolve como a página fica. */
  #depois = (fazer) => async (req, res) => {
    const casos = this.#de(req);
    await fazer(casos, req.utilizador, req.dados ?? {});
    res.json(await casos.ver.executar(req.utilizador));
  };

  ver = async (req, res) => { res.json(await this.#de(req).ver.executar(req.utilizador)); };
  aviso = async (req, res) => { res.json(await this.#de(req).aviso.executar(req.utilizador)); };
  ligar = this.#depois((c, u, { body }) => c.ligar.executar(u, body));
  desligar = this.#depois((c, u) => c.desligar.executar(u));
  estabelecimento = this.#depois((c, u, { body }) => c.escolherEstabelecimento.executar(u, body));
  tentar = this.#depois((c, u) => c.tentarAgora.executar(u));

  interruptor = async (req, res) => {
    const { params, body } = req.dados;
    res.json(await this.#de(req).interruptor.executar(req.utilizador, params.id, body));
  };

  papel = async (req, res) => { this.#pdf(res, await this.#de(req).papel.executar(req.utilizador, req.dados.params.id)); };
  papelNoPortal = async (req, res) => { this.#pdf(res, await this.#de(req).papelNoPortal.executar(req.utilizador, req.dados.params.id)); };

  #pdf(res, { nome, pdf }) { res.set('Cache-Control', 'no-store').type('application/pdf').attachment(nome).send(pdf); }

  /** A PJ Facturação avisa que há novidades. Responde-se já, e vai-se buscá-las a seguir. */
  avisada = (req, res) => {
    res.status(204).end();
    req.app.locals.facturacao?.acordar({ ligacao: req.ligacaoPJF });
  };
}
