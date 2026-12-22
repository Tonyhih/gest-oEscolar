import { conflito, naoEncontrado } from '../../middleware/erros.js';
import { CasoDeUsoPortal } from './CasoDeUsoPortal.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

/** Contas do portal criadas pela secretaria ou pelo director, com uma palavra-passe provisória. */
class CasoDeUsoContaPortal extends CasoDeUsoPortal {
  async criarConta(uow, u, { nome, email, perfil }) {
    const palavraPasseProvisoria = this.credenciais.gerarPalavraPasseProvisoria();
    const utilizador = await uow.inserirConta({
      escolaId: u.escolaId, nome, email, perfil, hash: await this.credenciais.gerarHash(palavraPasseProvisoria),
    });
    return { utilizador, palavraPasseProvisoria };
  }
}

/** Dá acesso ao portal a um encarregado de educação da escola. */
export class DarAcessoEncarregado extends CasoDeUsoContaPortal {
  async executar(u, encarregadoId, { email }) {
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      const e = await uow.encarregadoParaAlterar(encarregadoId, u.escolaId);
      if (!e) throw naoEncontrado('Encarregado');
      if (e.utilizador_id) throw conflito('Este encarregado já tem acesso ao portal.');
      const r = await this.criarConta(uow, u, { nome: e.nome, email, perfil: 'encarregado' });
      await uow.ligarEncarregadoAConta(encarregadoId, r.utilizador.id, email);
      eventos.registar(new DadosAlterados(u, { entidade: 'utilizador', entidadeId: r.utilizador.id, accao: 'acesso_portal_encarregado' }));
      return r;
    });
  }
}

/** Dá acesso ao portal ao próprio aluno. */
export class DarAcessoAluno extends CasoDeUsoContaPortal {
  async executar(u, alunoId, { email }) {
    return this.repositorio.emTransaccao(async (uow, eventos) => {
      const a = await uow.alunoParaAlterar(alunoId, u.escolaId);
      if (!a) throw naoEncontrado('Aluno');
      if (a.utilizador_id) throw conflito('Este aluno já tem acesso ao portal.');
      const r = await this.criarConta(uow, u, { nome: a.nome, email, perfil: 'aluno' });
      await uow.ligarAlunoAConta(alunoId, r.utilizador.id);
      eventos.registar(new DadosAlterados(u, { entidade: 'utilizador', entidadeId: r.utilizador.id, accao: 'acesso_portal_aluno' }));
      return r;
    });
  }
}
