import { casosDeUsoMatriculas } from '../aplicacao/matriculas/index.js';
import { ApresentadorMatriculas as V } from '../vistas/matriculas/ApresentadorMatriculas.js';

/**
 * Controller das matrículas (fase 4 da arquitectura-alvo): lê o pedido já validado (req.dados), chama o
 * caso de uso e devolve a vista JSON. Sem regras de negócio; as transições de estado estão no domínio.
 */
export class MatriculasController {
  #casos;

  /** @param {{ casosDeUso?: typeof casosDeUsoMatriculas }} [dependencias] */
  constructor({ casosDeUso = casosDeUsoMatriculas } = {}) {
    this.#casos = casosDeUso;
  }

  listar = async (req, res) => {
    res.json(V.lista(await this.#casos(req.bd).listar.executar(req.utilizador, req.dados.query)));
  };

  matricular = async (req, res) => {
    res.status(201).json(V.matricula(await this.#casos(req.bd).matricular.executar(req.utilizador, req.dados.body)));
  };

  matricularNovo = async (req, res) => {
    const r = await this.#casos(req.bd).matricularNovo.executar(req.utilizador, { ...req.dados.body, chave: req.chaveCodigos });
    res.status(201).json(V.nova(r));
  };

  importar = async (req, res) => {
    res.status(201).json(V.importacao(await this.#casos(req.bd).importar.executar(req.utilizador, req.dados.body)));
  };

  confirmar = async (req, res) => {
    res.status(201).json(V.matricula(await this.#casos(req.bd).confirmar.executar(req.utilizador, req.dados.body)));
  };

  mudarTurma = async (req, res) => {
    const { params, body } = req.dados;
    res.json(V.matricula(await this.#casos(req.bd).mudarTurma.executar(req.utilizador, { id: params.id, ...body })));
  };

  anular = async (req, res) => {
    const { params, body } = req.dados;
    res.json(V.matricula(await this.#casos(req.bd).anular.executar(req.utilizador, { id: params.id, ...body })));
  };

  desistir = async (req, res) => {
    const { params, body } = req.dados;
    res.json(V.matricula(await this.#casos(req.bd).desistir.executar(req.utilizador, { id: params.id, ...body })));
  };
}
