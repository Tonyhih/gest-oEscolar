import { casosDeUsoHorario } from '../aplicacao/horario/index.js';

/** Controller do horário automático (RF119): lê o pedido validado, chama o caso de uso e responde. */
export class HorarioController {
  #casos;

  /** @param {{ casosDeUso?: typeof casosDeUsoHorario }} [dependencias] */
  constructor({ casosDeUso = casosDeUsoHorario } = {}) { this.#casos = casosDeUso; }

  obter = async (req, res) => { res.json(await this.#casos(req.bd).obter.executar(req.utilizador, req.dados.query)); };

  gravar = async (req, res) => { res.json(await this.#casos(req.bd).gravar.executar(req.utilizador, req.dados.body)); };

  gravarHoras = async (req, res) => { res.json(await this.#casos(req.bd).gravarHoras.executar(req.utilizador, req.dados.body)); };

  gravarRegrasDisciplinas = async (req, res) => { res.json(await this.#casos(req.bd).gravarRegrasDisciplinas.executar(req.utilizador, req.dados.body)); };

  gravarEspacos = async (req, res) => { res.json(await this.#casos(req.bd).gravarEspacos.executar(req.utilizador, req.dados.body)); };

  publicar = async (req, res) => { res.json(await this.#casos(req.bd).publicar.executar(req.utilizador, req.dados.body)); };

  retirar = async (req, res) => {
    await this.#casos(req.bd).retirar.executar(req.utilizador, req.dados.query);
    res.status(204).end();
  };

  doProfessor = async (req, res) => { res.json(await this.#casos(req.bd).doProfessor.executar(req.utilizador)); };

  doAluno = async (req, res) => { res.json(await this.#casos(req.bd).doAluno.executar(req.utilizador, req.dados.params.id)); };

  pdf = async (req, res) => {
    const buffer = await this.#casos(req.bd).pdf.executar(req.utilizador, req.dados.query);
    res.type('application/pdf').attachment('horario.pdf').send(buffer);
  };
}
