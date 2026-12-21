import { casosDeUsoAutenticacao } from '../aplicacao/autenticacao/index.js';
import { casosDeUsoAcessos } from '../aplicacao/acessos/index.js';

/**
 * Controller da autenticação (Fase 3): lê o pedido validado, chama o caso de uso e responde com o mesmo JSON
 * de antes. Sem regras nem SQL (responsabilidade única). Junta os dois módulos só onde o pedido o exige: a
 * entrada com um código antigo e o código de recuperação na primeira troca de palavra-passe.
 */
export class AutenticacaoController {
  #config;
  #casos;
  #acessos;

  /**
   * @param {object} config  configuração da API (segredo e duração do token)
   * @param {{ casosDeUso?: typeof casosDeUsoAutenticacao, acessos?: typeof casosDeUsoAcessos }} [dependencias]
   */
  constructor(config, { casosDeUso = casosDeUsoAutenticacao, acessos = casosDeUsoAcessos } = {}) {
    this.#config = config;
    this.#casos = casosDeUso;
    this.#acessos = acessos;
  }

  #acao(fn, estado = 200) {
    return async (req, res) => {
      const corpo = await fn(this.#casos(req.bd, this.#config), req, req.dados ?? {}, req.utilizador);
      if (estado === 204) return res.status(204).end();
      res.status(estado).json(corpo);
    };
  }

  entrar = this.#acao(async (c, req, d) => {
    try {
      return await c.entrar.executar(d.body);
    } catch (erro) {
      // Um código de activação antigo (dado antes de as contas serem criadas logo): cria a conta agora,
      // com o código como palavra-passe provisória, e a pessoa escolhe a sua a seguir
      if (erro.estado === 401 && req.chaveCodigos && ['aluno', 'encarregado', undefined].includes(d.body.perfil)) {
        const id = await this.#acessos(req.bd, { chave: req.chaveCodigos })
          .entrarComCodigoAntigo.executar(d.body.email, d.body.palavraPasse, d.body.perfil);
        if (id) return c.iniciarSessaoDaConta.executar(id);
      }
      throw erro;
    }
  });

  eu = this.#acao((c, req, d, u) => c.eu.executar(u));
  // Sessão guardada no telemóvel (modo sem internet): troca o token por um novo enquanto ainda vale
  renovar = this.#acao((c, req, d, u) => c.renovar.executar(u, { desde: req.sessao.desde }));
  sair = this.#acao((c, req, d, u) => c.sair.executar(u, req.sessao), 204);
  sairPendente = this.#acao((c, req, d) => c.sairPendente.executar(d.body.jti), 204);

  alterarPalavraPasse = this.#acao(async (c, req, d, u) => {
    const sessao = await c.alterarPalavraPasse.executar(u, d.body);
    // Aluno e encarregado: ao trocar a palavra-passe provisória da escola recebem o código de recuperação
    const codigoRecuperacao = u.trocarPalavraPasse && req.chaveCodigos
      ? await this.#acessos(req.bd, { chave: req.chaveCodigos }).recuperacaoNaPrimeiraEntrada.executar(u) : null;
    return codigoRecuperacao ? { ...sessao, codigoRecuperacao } : sessao;
  });
}
