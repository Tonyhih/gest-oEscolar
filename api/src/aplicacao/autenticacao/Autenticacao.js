import { ErroAplicacao, regra } from '../../middleware/erros.js';
import { Entrada, NOME_UTILIZADOR } from '../../dominio/autenticacao/index.js';
import { sessao } from '../../vistas/utilizadores/sessao.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

/**
 * Base dos casos de uso da autenticação (Fase 3, RF05–RF06). Dependências (injecção manual pelo construtor):
 *   repositorio  RepositorioAutenticacao da ligação do pedido (consultas e emTransaccao)
 *   ligacao      a ligação do pedido (bloqueio por identificador)
 *   credenciais  { comparar(texto, hash), gerarHash(texto), gastarTempo(texto), codigoProvisorio(texto) }
 *   sessoes      Sessoes (iniciar, verificar)
 *   tentativas   { chaveEntrada(tipo, valor), comBloqueio(bd, chave, fn) }
 *   telefone     { normalizar(texto), valido(texto) }
 *
 * Auditoria (Fase 4, F4.2): os casos de uso registam o evento na unidade de trabalho (ou publicam-no com
 * repositorio.publicar, sem transacção) e o observador grava-o.
 *
 * Responsabilidade única: cada subclasse é uma operação. Inversão de dependências: sem SQL, bcrypt, JWT nem Express.
 */
export class CasoDeUsoAutenticacao {
  constructor({ repositorio, ligacao, credenciais, sessoes, tentativas, telefone }) {
    Object.assign(this, { repositorio, ligacao, credenciais, sessoes, tentativas, telefone });
  }

  get consultas() { return this.repositorio.consultas; }

  /**
   * Inicia a sessão de quem acabou de entrar. Ninguém é obrigado a trocar a palavra-passe que recebeu; na primeira
   * entrada com ela, a conta passa de «ainda não entrou» (trocar_palavra_passe) a «palavra-passe gerada, já em uso»
   * (senha_gerida). Assim, as folhas novas da turma não substituem a palavra-passe de quem já a usa, e ela continua
   * a aceitar-se como foi copiada do papel.
   */
  async sessaoDaEntrada(u) {
    if (!u.trocarPalavraPasse) return this.sessoes.iniciar(u);
    await this.repositorio.emTransaccao(async (uow, eventos) => {
      await uow.marcarPrimeiraEntrada(u.id);
      eventos.registar(new DadosAlterados(u, { entidade: 'utilizador', entidadeId: u.id, accao: 'primeira_entrada' }));
    });
    return this.sessoes.iniciar({ ...u, trocarPalavraPasse: false, senhaGerida: true });
  }
}

/**
 * RF05: login. Devolve o token e os dados da sessão. Com `perfil` (a opção escolhida no ecrã de entrada), a
 * conta tem de ser desse perfil: se não for, não entra e a mensagem indica a opção certa. Isto só se verifica
 * depois de a palavra-passe estar certa, para não revelar o perfil de uma conta a quem não a conhece.
 */
export class Entrar extends CasoDeUsoAutenticacao {
  async executar({ email, palavraPasse, perfil }) {
    // O campo aceita o nome de utilizador (4 algarismos), o telemóvel ou o email (equipa), o telemóvel (encarregados), o
    // n.º de processo (alunos) ou o email (todas as contas que o tenham; a administração da plataforma, só pela sua opção)
    const identificador = email.trim();
    const forma = Entrada.forma(identificador, perfil, this.telefone.valido);
    // Além do limite por IP, cada identificador fica bloqueado ao fim de várias tentativas falhadas
    const utilizador = await this.tentativas.comBloqueio(this.ligacao, this.tentativas.chaveEntrada(forma, identificador),
      () => this.#verificarCredenciais(identificador, palavraPasse, forma, perfil));
    const perfilErrado = Entrada.perfilErrado(perfil, utilizador.perfil);
    if (perfilErrado) throw new ErroAplicacao(perfilErrado, 403, 'PERFIL_DIFERENTE');
    return this.sessaoDaEntrada(utilizador);
  }

  /**
   * Contas que correspondem ao identificador: o email; o nome de utilizador gerado (4 algarismos, equipa da escola); o
   * telemóvel (equipa e encarregados: o mesmo número pode estar nas duas); o utilizador gerado do encarregado sem
   * telemóvel; ou o n.º de processo (alunos).
   * O mesmo n.º de processo pode existir em escolas diferentes: a palavra-passe decide qual é.
   */
  async #contas(identificador, perfil) {
    const c = this.consultas;
    if (identificador.includes('@')) return c.contasPorEmail(identificador);
    // Nome de utilizador gerado da equipa (4 algarismos). Um n.º de processo só com algarismos pode ser igual:
    // juntam-se as duas contas e a palavra-passe decide (pela opção do aluno, só o processo)
    const porNome = NOME_UTILIZADOR.test(identificador) && perfil !== 'aluno' ? await c.contasPorNomeUtilizador(identificador) : [];
    const porTelefone = await c.contasPorTelefone(this.telefone.normalizar(identificador));
    if (porTelefone.length) return [...porNome, ...porTelefone];
    const processo = Entrada.processo(identificador);
    if (!processo) return porNome;
    const encarregados = /\d{2}$/.test(processo) ? await c.encarregadosPorUtilizadorGerado(processo) : [];
    return [...porNome, ...encarregados, ...await c.alunosPorProcesso(processo)];
  }

  /** A conta com este identificador e esta palavra-passe, activa e de uma escola activa (senão, 401). */
  async #verificarCredenciais(identificador, palavraPasse, forma, perfil) {
    const contas = Entrada.porOpcao(perfil, (await this.#contas(identificador, perfil))
      .filter((c) => Entrada.contaDaOpcao(perfil, c.perfil)));
    // As palavras-passe que o sistema gera (o código provisório do aluno e do encarregado, e a da equipa) aceitam
    // minúsculas, espaços e a falta do hífen, como vêm copiadas do papel ou do WhatsApp. Só nessas contas, para
    // não afrouxar as palavras-passe escolhidas pelas pessoas
    const copiada = this.credenciais.codigoProvisorio(palavraPasse) ?? this.credenciais.senhaGerada(palavraPasse);
    let u = null;
    for (const c of contas) {
      if (await this.credenciais.comparar(palavraPasse, c.palavra_passe_hash)
        || (copiada && copiada !== palavraPasse && (c.senha_gerida || c.trocar_palavra_passe)
          && await this.credenciais.comparar(copiada, c.palavra_passe_hash))) {
        u = c; break;
      }
    }
    if (!contas.length) await this.credenciais.gastarTempo(palavraPasse);
    // A mesma mensagem para conta inexistente, palavra-passe errada, conta ou escola inactiva
    if (!u || !Entrada.contaActiva(u)) throw new ErroAplicacao(Entrada.mensagemCredenciaisErradas(forma), 401);
    return this.consultas.utilizador(u.id);
  }
}

/** Os dados da sessão do utilizador do pedido. */
export class SessaoActual extends CasoDeUsoAutenticacao {
  executar(u) { return sessao(u); }
}

/** Sessão guardada no telemóvel (modo sem internet): troca o token por um novo, sem passar o limite de 7 dias. */
export class RenovarSessao extends CasoDeUsoAutenticacao {
  executar(u, { desde }) { return this.sessoes.iniciar(u, { desde }); }
}

/** Inicia a sessão de uma conta pelo id (entrada com um código de activação antigo). */
export class IniciarSessaoDaConta extends CasoDeUsoAutenticacao {
  async executar(id) { return this.sessaoDaEntrada(await this.consultas.utilizador(id)); }
}

/**
 * RF06: alterar a própria palavra-passe. As sessões abertas noutros aparelhos terminam;
 * devolve um token novo para este continuar.
 */
export class AlterarPalavraPasse extends CasoDeUsoAutenticacao {
  async executar(u, { actual, nova }) {
    const hashActual = await this.consultas.hashDaPalavraPasse(u.id);
    // A que o sistema gerou (código ou palavra-passe) aceita-se como foi copiada, tal como na entrada
    const copiada = u.trocarPalavraPasse || u.senhaGerida ? (this.credenciais.codigoProvisorio(actual) ?? this.credenciais.senhaGerada(actual)) : null;
    if (!(await this.credenciais.comparar(actual, hashActual))
      && !(copiada && copiada !== actual && await this.credenciais.comparar(copiada, hashActual))) {
      throw regra('A palavra-passe actual está incorrecta.');
    }
    if (actual === nova) throw regra('A nova palavra-passe tem de ser diferente da actual.');
    const hash = await this.credenciais.gerarHash(nova);
    await this.repositorio.emTransaccao(async (uow, eventos) => {
      await uow.gravarPalavraPasse(u.id, hash);
      eventos.registar(new DadosAlterados(u, { entidade: 'utilizador', entidadeId: u.id, accao: 'alterar_palavra_passe' }));
    });
    return this.sessoes.iniciar(await this.consultas.utilizador(u.id));
  }
}

/**
 * «Sair»: o token deixa de valer no servidor (fica em sessoes_terminadas até expirar). Um token antigo, emitido
 * antes de haver jti, não se distingue dos outros da mesma conta: nesse caso terminam todas as sessões da conta.
 */
export class TerminarSessao extends CasoDeUsoAutenticacao {
  async executar(u, { jti, expira }) {
    if (jti) {
      await this.consultas.terminarSessao(jti, u.id, expira);
      await this.consultas.limparSessoesExpiradas();
    } else {
      await this.consultas.terminarTodasAsSessoes(u.id);
    }
  }
}

/**
 * «Sair» feito sem rede: só chega o jti (o telemóvel não guarda o token depois de sair).
 * Fica terminado por 30 dias, mais do que dura qualquer sessão. Um jti inventado não termina nada.
 */
export class TerminarSessaoPendente extends CasoDeUsoAutenticacao {
  executar(jti) { return this.consultas.terminarSessaoPendente(jti); }
}
