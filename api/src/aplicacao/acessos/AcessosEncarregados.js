import { camel } from '../../util/sql.js';
import { naoEncontrado, regra } from '../../middleware/erros.js';
import { CasoDeUsoAcessos, SEM_TELEFONE } from './CasoDeUsoAcessos.js';
import { ConsultasAcessos } from '../../repositorios/RepositorioAcessos.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

/** Para a ficha: «Este número já é de Joana Lukeny (mãe da Graça Lukeny)». */
export class ProcurarPorTelefone extends CasoDeUsoAcessos {
  async executar(u, { telefone }) {
    const e = await this.pessoas.encarregadoPorTelefone(this.ligacao, u.escolaId, telefone);
    if (!e) return { encarregado: null };
    const alunos = await this.repositorio.consultas.alunosDoTelefone(u.escolaId, e.telefone_normalizado);
    return { encarregado: { id: e.id, nome: e.nome, telefone: e.telefone, acessoPortal: e.utilizador_id !== null, alunos } };
  }
}

/** Ficha do aluno: «Dar acesso ao portal» (ou «Novo código», se o encarregado perdeu o acesso). */
export class GerarCodigoEncarregado extends CasoDeUsoAcessos {
  async executar(u, encarregadoId) {
    await this.direccaoTurma.exigirEncarregadoDaTurmaDirigida(this.ligacao, u, encarregadoId); // o director de turma: só os da sua turma
    return this.repositorio.emTransaccao(async (uow) => {
      const e = await uow.encarregadoDaEscola(encarregadoId, u.escolaId);
      if (!e) throw naoEncontrado('Encarregado');
      if (!e.telefone_normalizado) throw regra(SEM_TELEFONE);
      return this.folhaNova(uow, u, e, await this.credencial());
    });
  }
}

/**
 * Na matrícula: o código nasce com a ficha. Corre dentro da transacção da matrícula (MatricularNovo), por
 * isso recebe o cliente e os eventos dessa transacção em vez de abrir outra.
 */
export class CodigoNaMatricula extends CasoDeUsoAcessos {
  async executar(cliente, u, encarregadoId, eventos) {
    const uow = ConsultasAcessos.doCliente(cliente, eventos);
    const e = await uow.encarregado(encarregadoId);
    if (e.utilizador_id) return this.folha(uow, u, e, { codigo: null, expiraEm: null });
    if (!e.telefone_normalizado) return this.criarUtilizadorEncarregado(uow, u, e);
    try {
      return await this.folhaNova(uow, u, e);
    } catch (erro) {
      // O número já é de uma conta noutra escola: a matrícula fica feita, sem acesso ao portal por agora
      if (erro.estado !== 409) throw erro;
      return { ...(await this.folha(uow, u, e, { codigo: null, expiraEm: null })), aviso: erro.message };
    }
  }
}

/**
 * Ficha do aluno: «Criar utilizador» para o encarregado sem telemóvel. Se já tem o utilizador gerado,
 * gera outra palavra-passe (as sessões abertas terminam). O director de turma só cria o primeiro acesso.
 */
export class CriarUtilizadorEncarregado extends CasoDeUsoAcessos {
  async executar(u, encarregadoId, { aluno } = {}) {
    await this.direccaoTurma.exigirEncarregadoDaTurmaDirigida(this.ligacao, u, encarregadoId);
    return this.repositorio.emTransaccao(async (uow) => {
      const e = await uow.encarregadoDaEscola(encarregadoId, u.escolaId, { bloquear: true });
      if (!e) throw naoEncontrado('Encarregado');
      if (!e.utilizador_id) return this.criarUtilizadorEncarregado(uow, u, e, aluno);
      const conta = await uow.contaComUtilizador(e.utilizador_id);
      if (!conta?.nome_utilizador) {
        throw regra('Este encarregado já tem conta no portal com o telemóvel. Para repor a palavra-passe, use «Novo código».');
      }
      await this.exigirPrimeiraActivacao(uow, u, conta.id);
      const palavraPasse = this.credenciais.gerarSenha();
      await uow.porPalavraPasseProvisoria(conta.id, await this.credenciais.gerarHash(palavraPasse));
      uow.eventos.registar(new DadosAlterados(u, {
        entidade: 'encarregado', entidadeId: e.id, accao: 'repor_palavra_passe', depois: { utilizador: conta.nome_utilizador },
      }));
      return this.folhaUtilizador(uow, u, e, { utilizador: conta.nome_utilizador, palavraPasse, nova: true });
    });
  }
}

/** Ideia 10: quem já tem acesso ao portal na turma. */
export class EstadoAcessosTurma extends CasoDeUsoAcessos {
  async executar(u, turmaId) {
    await this.turmaDosAcessos(u, turmaId);
    const linhas = camel(await this.repositorio.consultas.encarregadosDaTurma(turmaId));
    const conta = (estado) => linhas.filter((l) => l.estado === estado).length;
    return { alunos: linhas, totais: { activo: conta('activo'), codigo: conta('codigo'), semAcesso: conta('sem_acesso'), semEncarregado: conta(null) } };
  }
}

/**
 * Ideia 7: folhas de acesso da turma toda (para a reunião de pais). Gera as credenciais de cada encarregado
 * principal que ainda não entrou no portal (quem já tinha uma folha e não a usou recebe uma nova, que
 * substitui a anterior); um encarregado com vários filhos na turma recebe uma só folha.
 */
export class GerarCodigosTurma extends CasoDeUsoAcessos {
  async executar(u, turmaId) {
    const t = await this.turmaDosAcessos(u, turmaId);
    const quantos = (await this.repositorio.consultas.encarregadosDaTurma(turmaId))
      .filter((l) => l.encarregado_id && l.estado !== 'activo').length;
    const creds = await Promise.all(Array.from({ length: quantos }, () => this.credencial()));
    return this.repositorio.emTransaccao(async (uow) => {
      const folhas = [];
      const feitos = new Set();
      let jaActivos = 0;
      let semEncarregado = 0;
      const semTelefone = [];
      const numeroOcupado = [];
      for (const l of await uow.encarregadosDaTurma(turmaId)) {
        if (!l.encarregado_id) { semEncarregado += 1; continue; }
        if (l.estado === 'activo') { jaActivos += 1; continue; }
        const e = await uow.encarregado(l.encarregado_id);
        // Sem telemóvel, o código não serve: o acesso é o utilizador gerado na ficha do aluno
        if (!e.telefone_normalizado) { semTelefone.push({ encarregado: e.nome, aluno: l.aluno }); continue; }
        if (feitos.has(e.telefone_normalizado)) continue;
        feitos.add(e.telefone_normalizado);
        try {
          folhas.push(await this.folhaNova(uow, u, e, creds.pop()));
        } catch (erro) {
          if (erro.estado !== 409) throw erro;
          numeroOcupado.push({ encarregado: e.nome, aluno: l.aluno });
        }
      }
      return { turma: t.designacao, folhas, jaActivos, semEncarregado, semTelefone, numeroOcupado };
    });
  }
}
