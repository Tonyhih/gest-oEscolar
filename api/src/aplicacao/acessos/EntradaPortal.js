import { timingSafeEqual } from 'node:crypto';
import { ErroAplicacao, conflito } from '../../middleware/erros.js';
import { CodigoAcesso } from '../../dominio/acessos/CodigoAcesso.js';
import { CasoDeUsoAcessos } from './CasoDeUsoAcessos.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

const limpar = (codigo) => CodigoAcesso.limpar(codigo);

const ERRO_ACTIVAR = () => new ErroAplicacao(
  'O número de telemóvel ou o código não estão certos, ou o código já foi usado ou caducou.', 400, 'CODIGO_INVALIDO');
const ERRO_RECUPERAR = () => new ErroAplicacao(
  'O número de telemóvel ou o código de recuperação não estão certos.', 400, 'CODIGO_INVALIDO');
const ERRO_ACTIVAR_ALUNO = () => new ErroAplicacao(
  'O n.º de processo ou o código não estão certos, ou o código já foi usado ou caducou.', 400, 'CODIGO_INVALIDO');
const ERRO_RECUPERAR_ALUNO = () => new ErroAplicacao(
  'O n.º de processo ou o código de recuperação não estão certos.', 400, 'CODIGO_INVALIDO');
const ERRO_ANTIGO = new Error('código antigo sem efeito');

/** Compara o HMAC guardado com o do código dado, em tempo constante. */
function mesmoHmac(guardado, dado) {
  if (!guardado) return false;
  const esperado = Buffer.from(guardado, 'hex');
  return esperado.length === dado.length && timingSafeEqual(esperado, dado);
}

/**
 * Activação pelo próprio encarregado: telemóvel + código + palavra-passe escolhida por ele.
 * Cria a conta (ou, se já a tinha, troca a palavra-passe) e entra logo no portal.
 */
export class ActivarConta extends CasoDeUsoAcessos {
  executar(dados) {
    return this.tentativas.comBloqueio(this.ligacao, this.tentativas.chaveEntrada('telefone', dados.telefone), () => this.#activar(dados));
  }

  async #activar({ telefone, codigo, palavraPasse }) {
    const n = this.pessoas.normalizarTelefone(telefone);
    const hash = await this.credenciais.gerarHash(palavraPasse);
    const r = await this.repositorio.emTransaccao(async (uow) => {
      const ca = await uow.codigoAntigoDoEncarregado(this.hmac(codigo));
      // A mesma resposta para código errado, usado, caducado ou de outro número
      const codigoAntigo = ca && CasoDeUsoAcessos.codigoDaLinha(ca);
      if (!ca || !codigoAntigo.serve(ca.agora_bd) || ca.telefone_normalizado !== n) throw ERRO_ACTIVAR();

      let id = ca.utilizador_id;
      if (id) {
        const conta = await uow.conta(id);
        // Um código dado por um professor não repõe a palavra-passe de uma conta que já existe
        if (!codigoAntigo.podeReporConta({ estado: conta.estado })) throw ERRO_ACTIVAR();
        await uow.definirPalavraPasseETelefone(id, hash, n);
      } else {
        const outra = await uow.contaPorTelefone(n);
        if (outra) {
          throw conflito(outra.escola_id === ca.escola_id
            ? 'Este número já tem uma conta nesta escola. Entre com o telemóvel e a palavra-passe.'
            : 'Este número já tem uma conta do PJschool noutra escola. Fale com a secretaria.');
        }
        // O email da ficha fica na conta se ainda não estiver a ser usado por outra
        const email = ca.email && await uow.emailLivre(ca.email) ? ca.email : null;
        id = await uow.inserirContaEncarregado({ escolaId: ca.escola_id, nome: ca.nome, email, telefone: n, hash, provisoria: false });
      }
      await this.ligarFichas(uow, ca.escola_id, n, id);
      const codigoRecuperacao = await this.novaRecuperacao(uow, id);
      uow.eventos.registar(new DadosAlterados({ id, escolaId: ca.escola_id }, { entidade: 'utilizador', entidadeId: id, accao: 'activar_conta_portal' }));
      return { id, codigoRecuperacao };
    });
    return this.sessaoCom(r.id, r.codigoRecuperacao);
  }
}

/** Recuperação automática: telemóvel + código de recuperação → palavra-passe nova e código novo. */
export class RecuperarConta extends CasoDeUsoAcessos {
  executar(dados) {
    return this.tentativas.comBloqueio(this.ligacao, this.tentativas.chaveEntrada('telefone', dados.telefone), () => this.#recuperar(dados));
  }

  async #recuperar({ telefone, codigo, palavraPasse }) {
    const u = await this.repositorio.consultas.contaParaRecuperar(this.pessoas.normalizarTelefone(telefone));
    const esperado = Buffer.from(u?.recuperacao_hash ?? '0'.repeat(64), 'hex');
    const dado = Buffer.from(this.hmacRecuperacao(codigo), 'hex');
    const certo = esperado.length === dado.length && timingSafeEqual(esperado, dado);
    if (!u || !u.recuperacao_hash || !certo || u.estado !== 'activo' || (u.escola_estado && u.escola_estado !== 'activo')) {
      await this.credenciais.gastarTempo(palavraPasse);
      throw ERRO_RECUPERAR();
    }
    return this.trocarPalavraPasse(u.id, palavraPasse);
  }

  /** Palavra-passe nova, código de recuperação novo, auditoria e a sessão. */
  async trocarPalavraPasse(id, palavraPasse) {
    const hash = await this.credenciais.gerarHash(palavraPasse);
    const codigoRecuperacao = await this.repositorio.emTransaccao(async (uow) => {
      await uow.definirPalavraPasse(id, hash);
      const novo = await this.novaRecuperacao(uow, id);
      const conta = await this.sessoes.carregarUtilizador(uow.cliente, id);
      uow.eventos.registar(new DadosAlterados(conta, { entidade: 'utilizador', entidadeId: id, accao: 'recuperar_palavra_passe' }));
      return novo;
    });
    return this.sessaoCom(id, codigoRecuperacao);
  }
}

/**
 * Activação pelo próprio aluno: n.º de processo + código + palavra-passe escolhida por ele.
 * Cria a conta (sem email) ou, se já a tinha, troca a palavra-passe, e entra logo no portal.
 */
export class ActivarContaAluno extends CasoDeUsoAcessos {
  executar(dados) {
    return this.tentativas.comBloqueio(this.ligacao, this.tentativas.chaveEntrada('processo', dados.numeroProcesso), () => this.#activar(dados));
  }

  async #activar({ numeroProcesso, codigo, palavraPasse }) {
    const hash = await this.credenciais.gerarHash(palavraPasse);
    const r = await this.repositorio.emTransaccao(async (uow) => {
      const ca = await uow.codigoAntigoDoAluno(this.hmac(codigo));
      // A mesma resposta para código errado, usado, caducado ou de outro aluno
      const codigoAntigo = ca && CasoDeUsoAcessos.codigoDaLinha(ca);
      if (!ca || !codigoAntigo.serve(ca.agora_bd) || limpar(ca.numero_processo) !== limpar(numeroProcesso) || ca.estado !== 'activo') {
        throw ERRO_ACTIVAR_ALUNO();
      }
      let id = ca.utilizador_id;
      if (id) {
        const conta = await uow.conta(id);
        if (!codigoAntigo.podeReporConta({ estado: conta.estado })) throw ERRO_ACTIVAR_ALUNO();
        await uow.definirPalavraPasse(id, hash);
      } else {
        id = await uow.inserirContaAluno({ escolaId: ca.escola_id, nome: ca.nome, hash, provisoria: false });
        await uow.ligarAlunoAConta(ca.id, id);
      }
      await uow.gastarCodigosDoAluno(ca.id);
      const codigoRecuperacao = await this.novaRecuperacao(uow, id);
      uow.eventos.registar(new DadosAlterados({ id, escolaId: ca.escola_id }, { entidade: 'utilizador', entidadeId: id, accao: 'activar_conta_portal' }));
      return { id, codigoRecuperacao };
    });
    return this.sessaoCom(r.id, r.codigoRecuperacao);
  }
}

/** Recuperação automática do aluno: n.º de processo + código de recuperação → palavra-passe nova. */
export class RecuperarContaAluno extends RecuperarConta {
  executar(dados) {
    return this.tentativas.comBloqueio(this.ligacao, this.tentativas.chaveEntrada('processo', dados.numeroProcesso), () => this.#recuperar(dados));
  }

  async #recuperar({ numeroProcesso, codigo, palavraPasse }) {
    const dado = Buffer.from(this.hmacRecuperacao(codigo), 'hex');
    const u = (await this.repositorio.consultas.contasPorProcesso(limpar(numeroProcesso))).find((x) => mesmoHmac(x.recuperacao_hash, dado));
    if (!u || u.estado !== 'activo' || u.escola_estado !== 'activo') {
      await this.credenciais.gastarTempo(palavraPasse);
      throw ERRO_RECUPERAR_ALUNO();
    }
    return this.trocarPalavraPasse(u.id, palavraPasse);
  }
}

/**
 * Os códigos de activação dados antes de as contas passarem a ser criadas logo (ainda por usar e dentro do
 * prazo) servem no ecrã de entrada, com o n.º de processo ou o telemóvel: a conta é criada nesse momento,
 * com o código como palavra-passe provisória, e a pessoa escolhe logo a sua. Devolve o id da conta, ou null.
 * Quem tem o código já o podia usar na activação, por isso isto não abre nada que ele não abrisse.
 */
export class EntrarComCodigoAntigo extends CasoDeUsoAcessos {
  async executar(identificador, palavraPasse, perfil) {
    const provisoria = this.credenciais.codigoProvisorio(palavraPasse);
    if (!provisoria) return null;
    return this.repositorio.emTransaccao(async (uow) => {
      const ca = await uow.codigoAntigo(this.hmac(palavraPasse));
      if (!ca) return null;
      const codigo = CasoDeUsoAcessos.codigoDaLinha(ca);
      if (!codigo.serve(ca.agora_bd)) return null;
      const hash = await this.credenciais.gerarHash(provisoria);
      const sistema = { escolaId: ca.escola_id };
      // Um código dado por um professor não repõe a palavra-passe de quem já entrou no portal
      const verificar = async (id) => {
        const conta = await uow.conta(id);
        if (!codigo.podeReporConta({ estado: conta?.estado, trocarPalavraPasse: conta?.trocar_palavra_passe }, { aceitarProvisoria: true })) {
          throw ERRO_ANTIGO;
        }
      };
      try {
        if (ca.aluno_id) {
          if (perfil && perfil !== 'aluno') return null;
          const a = await uow.aluno(ca.aluno_id);
          if (!a || a.estado !== 'activo' || limpar(a.numero_processo) !== limpar(identificador)) return null;
          if (a.utilizador_id) await verificar(a.utilizador_id);
          const id = await this.contaAluno(uow, a, { hash });
          uow.eventos.registar(new DadosAlterados({ ...sistema, id }, { entidade: 'utilizador', entidadeId: id, accao: 'activar_conta_portal' }));
          return id;
        }
        if (perfil && perfil !== 'encarregado') return null;
        const e = await uow.encarregado(ca.encarregado_id);
        if (!e?.telefone_normalizado || e.telefone_normalizado !== this.pessoas.normalizarTelefone(identificador)) return null;
        const id = await this.contaEncarregado(uow, e, { hash }, verificar);
        uow.eventos.registar(new DadosAlterados({ ...sistema, id }, { entidade: 'utilizador', entidadeId: id, accao: 'activar_conta_portal' }));
        return id;
      } catch (erro) {
        if (erro === ERRO_ANTIGO || erro.estado === 409 || erro.estado === 422) return null;
        throw erro;
      }
    });
  }
}

/**
 * Na primeira troca da palavra-passe provisória (a do código da escola): o código de recuperação, mostrado
 * uma só vez. Só o aluno e o encarregado com telemóvel podem repor a palavra-passe sozinhos.
 */
export class RecuperacaoNaPrimeiraEntrada extends CasoDeUsoAcessos {
  async executar(u) {
    if (u.perfil !== 'aluno' && !(u.perfil === 'encarregado' && u.telefone)) return null;
    return this.repositorio.emTransaccao((uow) => this.novaRecuperacao(uow, u.id));
  }
}
