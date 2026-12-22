import { ErroAplicacao } from '../../middleware/erros.js';
import { AcessoRestrito, MINUTOS_ABERTO } from '../../dominio/acessoRestrito/index.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

/**
 * Base dos casos de uso do acesso restrito (Fase 3). Dependências (injecção manual pelo construtor):
 *   repositorio  RepositorioAcessoRestrito da ligação do pedido (consultas e emTransaccao)
 *   ligacao      a ligação do pedido (o bloqueio por tentativas)
 *   credenciais  { comparar(texto, hash) }
 *   tentativas   { chave(u), exigirNaoBloqueado(bd, chaves), registarFalha(bd, chave), limparFalhas(bd, chaves) }
 *
 * Auditoria (Fase 4, F4.2): os casos de uso registam o evento na unidade de trabalho (ou publicam-no com
 * repositorio.publicar, sem transacção) e o observador grava-o.
 *
 * Responsabilidade única: cada subclasse é uma operação. Inversão de dependências: sem SQL, bcrypt nem Express.
 */
export class CasoDeUsoAcessoRestrito {
  constructor({ repositorio, ligacao, credenciais, tentativas }) {
    Object.assign(this, { repositorio, ligacao, credenciais, tentativas });
  }

  get consultas() { return this.repositorio.consultas; }
}

/** Se esta sessão tem o acesso aberto (e até quando). */
export class EstadoAcessoRestrito extends CasoDeUsoAcessoRestrito {
  async executar(u, sessao) {
    return AcessoRestrito.estado(sessao?.jti ? await this.consultas.aberto(sessao.jti, u.id) : null);
  }
}

/**
 * Abre o acesso restrito nesta sessão, com a palavra-passe do administrador confirmada outra vez. Muitas
 * tentativas erradas bloqueiam a entrada durante uns minutos (como no login). Fica tudo na auditoria.
 */
export class AbrirAcessoRestrito extends CasoDeUsoAcessoRestrito {
  async executar(u, sessao, { palavraPasse }) {
    if (!AcessoRestrito.podeAbrir(sessao)) {
      throw new ErroAplicacao('Saia e volte a entrar no PJschool para usar o acesso restrito.', 403, 'ACESSO_RESTRITO');
    }
    const chave = this.tentativas.chave(u);
    await this.tentativas.exigirNaoBloqueado(this.ligacao, [chave]);
    const hash = await this.consultas.hashDaPalavraPasse(u.id);
    const certa = Boolean(hash) && await this.credenciais.comparar(palavraPasse, hash);
    if (!certa) {
      await this.repositorio.emTransaccao(async (uow, eventos) => {
        await this.tentativas.registarFalha(uow.cliente, chave);
        eventos.registar(new DadosAlterados(u, { entidade: 'acesso_restrito', accao: 'acesso_restrito_recusado' }));
      });
      throw new ErroAplicacao('A palavra-passe não está certa.', 422, 'PALAVRA_PASSE_ERRADA');
    }
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      await this.tentativas.limparFalhas(uow.cliente, [chave]);
      const ate = await uow.abrir(sessao.jti, u.id, MINUTOS_ABERTO);
      eventos.registar(new DadosAlterados(u, { entidade: 'acesso_restrito', accao: 'abrir_acesso_restrito' }));
      return { aberto: true, ate };
    });
  }
}

/** Fecha o acesso restrito nesta sessão. */
export class FecharAcessoRestrito extends CasoDeUsoAcessoRestrito {
  async executar(u, sessao) {
    if (sessao?.jti) await this.consultas.fechar(sessao.jti, u.id);
    return AcessoRestrito.fechado();
  }
}

/** A obrigatoriedade do pedido assinado na redefinição (só no acesso restrito). Fica na auditoria. */
export class DefinirPedidoObrigatorio extends CasoDeUsoAcessoRestrito {
  executar(u, { pedidoAssinadoObrigatorio }) {
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      const antes = await uow.pedidoObrigatorio();
      await uow.definirPedidoObrigatorio(pedidoAssinadoObrigatorio, u.id);
      eventos.registar(new DadosAlterados(u, {
        entidade: 'plataforma', accao: 'actualizar_definicoes',
        antes: { pedidoAssinadoObrigatorio: antes }, depois: { pedidoAssinadoObrigatorio },
      }));
      return { pedidoAssinadoObrigatorio };
    });
  }
}
