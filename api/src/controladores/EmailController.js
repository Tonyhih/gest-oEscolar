import { ligacoesEmail } from '../aplicacao/email/index.js';
import { emailDisponivel } from '../infra/email/index.js';

/**
 * Confirmação do email e recuperação da palavra-passe por email. Sem regras nem SQL: lê o pedido validado
 * e chama o caso de uso (aplicacao/email).
 */
export class EmailController {
  #casos(req) { return ligacoesEmail(req.bd); }

  /** Pública: as páginas mostram «Esqueci a palavra-passe» por email só quando há envio. */
  estado = (req, res) => { res.json({ disponivel: emailDisponivel() }); };
  confirmar = async (req, res) => { res.json(await this.#casos(req).confirmar(req.dados.body.codigo)); };
  esqueci = async (req, res) => { res.json(await this.#casos(req).pedirRecuperacao(req.dados.body.email)); };
  repor = async (req, res) => { res.json(await this.#casos(req).repor(req.dados.body.codigo, req.dados.body.palavraPasse)); };
  /** A conta da sessão pede a ligação de confirmação. */
  pedirConfirmacao = async (req, res) => { res.json(await this.#casos(req).pedirConfirmacao(req.utilizador)); };
}
