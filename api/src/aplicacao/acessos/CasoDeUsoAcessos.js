import { createHmac, randomBytes } from 'node:crypto';
import { conflito, naoEncontrado, proibido, regra } from '../../middleware/erros.js';
import { CodigoAcesso } from '../../dominio/acessos/CodigoAcesso.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

// Acesso dos encarregados de educação e dos alunos ao portal, sem email (Fase 3: casos de uso):
//  1. a escola gera as credenciais (na matrícula, na ficha do aluno, para a turma toda ou ao aprovar um pedido)
//     e a conta fica logo activa: o telemóvel (ou o n.º de processo) e um código, que é a palavra-passe;
//  2. a pessoa entra no ecrã de entrada com o telemóvel (ou o n.º de processo) e o código, sem ser obrigada a trocá-lo;
//  3. se mudar a palavra-passe (no menu ou no perfil), recebe então um código de recuperação para repor a palavra-passe sozinha, quando a esquecer.
// Os códigos de activação dados antes disto (tabela codigos_acesso) continuam a servir até caducarem.
// Na mesma escola, o mesmo número de telemóvel é a mesma pessoa: uma conta vê todos os educandos.

export const NUMERO_OCUPADO = 'Este número de telemóvel já está numa conta do PJschool de outra escola ou de outro perfil. '
  + 'Confirme o número com a família e corrija a ficha.';
export const CONTA_JA_ACTIVA = 'já entrou no portal com a sua palavra-passe. Se a esqueceu, pode usar o código de recuperação '
  + 'ou pedir um código novo à secretaria.';
export const SEM_TELEFONE = 'Este encarregado não tem telemóvel na ficha. Use «Criar utilizador»: o sistema gera o utilizador '
  + '(n.º de processo do educando e dois algarismos) e uma palavra-passe para entregar em papel.';

/** «LDA 101/0008» → «LDA-101-0008»: só letras maiúsculas, algarismos e hífenes. */
const baseUtilizador = (numeroProcesso) => String(numeroProcesso).toUpperCase()
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 44);

/** O aluno já entrou no portal (com a palavra-passe da escola ou com a sua)? */
export const jaEntrou = (a) => Boolean(a.utilizador_id) && a.conta_estado === 'activo' && !a.conta_provisoria;

/**
 * Base dos casos de uso dos acessos ao portal. Dependências (injecção manual pelo construtor, ARCHITECTURE §4):
 *   repositorio    RepositorioAcessos da ligação do pedido (consultas e emTransaccao)
 *   ligacao        a ligação do pedido, para os serviços que ainda a pedem (bloqueio por tentativas, sessão)
 *   credenciais    { gerarHash, gerarSenha, codigoProvisorio, gastarTempo }
 *   sessoes        { carregarUtilizador(executor, id), iniciarSessao(config, u) }
 *   tentativas     { comBloqueio(bd, chave, fn), chaveEntrada(tipo, valor) }
 *   pessoas        { encarregadoPorTelefone(executor, escolaId, telefone), normalizarTelefone(telefone) }
 *   direccaoTurma  { exigirEncarregadoDaTurmaDirigida(bd, u, encarregadoId) }
 *   chave          chave dos HMAC dos códigos (deriva do segredo da API)
 *   config         configuração da API (para emitir a sessão)
 *   aleatorio      bytes aleatórios (os testes passam bytes fixos)
 *
 * Auditoria (Fase 4, F4.2): os casos de uso registam o evento nos eventos da unidade de trabalho (uow.eventos, que
 * também chegam aos passos partilhados abaixo) e o observador grava-o na mesma transacção.
 *
 * Responsabilidade única: cada subclasse é uma operação; esta base só junta os passos que várias partilham.
 * Inversão de dependências: nada aqui importa o SQL, o Express ou os serviços; tudo chega pelo construtor.
 */
export class CasoDeUsoAcessos {
  constructor({ repositorio, ligacao, credenciais, sessoes, tentativas, pessoas, direccaoTurma, chave, config,
    aleatorio = randomBytes }) {
    Object.assign(this, { repositorio, ligacao, credenciais, sessoes, tentativas, pessoas, direccaoTurma, chave, config, aleatorio });
  }

  // ---------------------------------------------------------------------- Códigos

  /** Código legível em grupos de 4: «K7PQ-4XZM». */
  gerarCodigo(grupos) { return CodigoAcesso.deBytes(this.aleatorio(grupos * 4), grupos); }

  /** Só o HMAC do código fica na base de dados. */
  hmac(codigo) { return createHmac('sha256', this.chave).update(CodigoAcesso.limpar(codigo)).digest('hex'); }

  hmacRecuperacao(codigo) { return this.hmac(`rec:${CodigoAcesso.limpar(codigo)}`); }

  /** Código novo e o hash dele como palavra-passe provisória (o bcrypt corre fora da transacção, em paralelo). */
  async credencial() {
    const codigo = this.gerarCodigo(2);
    return { codigo, hash: await this.credenciais.gerarHash(this.credenciais.codigoProvisorio(codigo)) };
  }

  /** O código da tabela codigos_acesso (linha com as colunas codigo_*) como objecto do domínio. */
  static codigoDaLinha(ca) {
    return CodigoAcesso.daLinha({
      usado_em: ca.codigo_usado_em, expira_em: ca.codigo_expira_em, criador_perfil: ca.criador_perfil, escola_estado: ca.escola_estado,
    });
  }

  /** Novo código de recuperação (mostrado uma só vez). */
  async novaRecuperacao(uow, utilizadorId) {
    const codigo = this.gerarCodigo(3);
    await uow.definirRecuperacao(utilizadorId, this.hmacRecuperacao(codigo));
    return codigo;
  }

  // ---------------------------------------------------------------------- Contas

  /**
   * O código passa a ser a palavra-passe provisória da conta: a pessoa entra com ele e pode mudá-lo depois.
   * As sessões abertas noutros aparelhos terminam. Uma conta desactivada não é reactivada por isto.
   */
  async porPalavraPasseProvisoria(uow, id, hash, quem) {
    const conta = await uow.contaBloqueada(id);
    if (conta && conta.estado !== 'activo') {
      throw regra(`A conta do portal ${quem} está desactivada. Fale com o director da escola para a reactivar.`);
    }
    await uow.porPalavraPasseProvisoria(id, hash);
  }

  /**
   * Conta do encarregado com este telemóvel, já activa (dentro de uma transacção). Se não existe, é criada
   * com o código como palavra-passe provisória; se já existe (nesta ficha ou noutra ficha com o mesmo número
   * na escola), o código passa a ser a palavra-passe provisória dela. Liga todas as fichas com o mesmo número.
   */
  async contaEncarregado(uow, e, { hash }, verificar = async () => {}) {
    const n = e.telefone_normalizado;
    let id = e.utilizador_id;
    if (!id) {
      const outra = await uow.contaPorTelefone(n);
      if (outra && (outra.escola_id !== e.escola_id || outra.perfil !== 'encarregado')) throw conflito(NUMERO_OCUPADO);
      id = outra?.id ?? null;
    }
    if (id) {
      await verificar(id);
      await this.porPalavraPasseProvisoria(uow, id, hash, 'deste encarregado');
      await uow.acrescentarTelefoneSeLivre(id, n);
    } else {
      id = await this.inserirContaEncarregado(uow, e, hash, e.email || null);
    }
    await this.ligarFichas(uow, e.escola_id, n, id);
    return id;
  }

  /**
   * Cria a conta do encarregado. A secretaria só vê as contas da sua escola: um número (ou um email) que
   * já é de uma conta noutra escola só se descobre pelo índice único, por isso a tentativa corre num
   * savepoint e a transacção continua utilizável (as folhas da turma seguem para os outros encarregados).
   */
  async inserirContaEncarregado(uow, e, hash, email) {
    await uow.savepoint('conta_encarregado');
    try {
      const id = await uow.inserirContaEncarregado({
        escolaId: e.escola_id, nome: e.nome, email, telefone: e.telefone_normalizado, hash, provisoria: true,
      });
      await uow.libertarSavepoint('conta_encarregado');
      return id;
    } catch (erro) {
      await uow.voltarAoSavepoint('conta_encarregado');
      if (erro.code !== '23505') throw erro;
      // O email da ficha já é de outra conta: a conta fica sem ele (entra com o telemóvel)
      if (email && String(erro.constraint ?? erro.message).includes('email')) return this.inserirContaEncarregado(uow, e, hash, null);
      throw conflito(NUMERO_OCUPADO);
    }
  }

  /** Liga a conta a todas as fichas do mesmo encarregado na escola e anula os códigos por usar. */
  async ligarFichas(uow, escolaId, telefoneNormalizado, utilizadorId) {
    const ids = await uow.ligarFichasDoTelefone(escolaId, telefoneNormalizado, utilizadorId);
    await uow.gastarCodigosDosEncarregados(ids);
  }

  /**
   * O director de turma só dá as credenciais até a pessoa entrar pela primeira vez. Depois disso, um código
   * novo repõe a palavra-passe que ela escolheu: isso só a secretaria e a direcção fazem.
   */
  async exigirPrimeiraActivacao(uow, u, utilizadorId, quem = 'Este encarregado') {
    if (u.perfil !== 'professor' || !utilizadorId) return;
    const conta = await uow.conta(utilizadorId);
    if (conta?.estado === 'activo' && !conta.trocar_palavra_passe) throw regra(`${quem} ${CONTA_JA_ACTIVA}`);
  }

  /**
   * Conta do aluno, já activa (dentro de uma transacção): criada com o código como palavra-passe provisória
   * ou, se já existe, com o código como palavra-passe provisória nova. Os códigos antigos por usar caducam.
   */
  async contaAluno(uow, aluno, { hash }) {
    let id = aluno.utilizador_id;
    if (id) {
      await this.porPalavraPasseProvisoria(uow, id, hash, 'deste aluno');
    } else {
      id = await uow.inserirContaAluno({ escolaId: aluno.escola_id, nome: aluno.nome, hash, provisoria: true });
      await uow.ligarAlunoAConta(aluno.id, id);
    }
    await uow.gastarCodigosDoAluno(aluno.id);
    return id;
  }

  // ---------------------------------------------------------------------- Folhas de acesso dos encarregados

  /** Credenciais novas do encarregado com telemóvel: a conta fica logo activa (dentro de uma transacção). */
  async novoCodigo(uow, u, encarregado, cred) {
    const credencial = cred ?? await this.credencial();
    const utilizadorId = await this.contaEncarregado(uow, encarregado, credencial,
      (id) => this.exigirPrimeiraActivacao(uow, u, id));
    uow.eventos.registar(new DadosAlterados(u, { entidade: 'encarregado', entidadeId: encarregado.id, accao: 'codigo_acesso_portal' }));
    return { codigo: credencial.codigo, expiraEm: null, utilizadorId };
  }

  /** Gera as credenciais e devolve a folha a entregar ao encarregado. */
  async folhaNova(uow, u, e, cred) {
    const r = await this.novoCodigo(uow, u, e, cred);
    return this.folha(uow, u, { ...e, utilizador_id: r.utilizadorId }, r);
  }

  /** O que a folha de acesso e a mensagem de WhatsApp precisam de mostrar. */
  async folha(uow, u, encarregado, { codigo, expiraEm }) {
    const alunos = await uow.alunosDaFolha(u.escolaId, encarregado.telefone_normalizado ?? null, encarregado.id);
    const escola = await uow.escola(u.escolaId);
    return {
      codigo, expiraEm,
      encarregado: {
        id: encarregado.id, nome: encarregado.nome, telefone: encarregado.telefone,
        telefoneNormalizado: encarregado.telefone_normalizado, contaActiva: encarregado.utilizador_id !== null,
      },
      alunos, escola: { nome: escola.nome },
    };
  }

  // ---------------------------------------------------------------------- Encarregado sem telemóvel

  /**
   * Nome de utilizador do encarregado sem telemóvel: o n.º de processo do educando, um hífen e dois algarismos,
   * a começar em 01 (o segundo encarregado do mesmo aluno fica com 02). Único em toda a plataforma.
   */
  async nomeUtilizadorEncarregado(uow, numeroProcesso) {
    const base = baseUtilizador(numeroProcesso) || 'EE';
    for (let n = 1; n <= 99; n += 1) {
      const nome = `${base}-${String(n).padStart(2, '0')}`;
      if (await uow.nomeUtilizadorLivre(nome)) return nome;
    }
    throw regra('Não foi possível gerar o nome de utilizador deste encarregado.');
  }

  /** O educando que dá o nome ao utilizador: o aluno indicado, se for deste encarregado, ou o primeiro dele. */
  async educandoDoUtilizador(uow, e, alunoId) {
    const alunos = await uow.educandosDoEncarregado(e.id);
    const a = alunos.find((x) => x.id === alunoId) ?? alunos[0];
    if (!a) throw regra('Ligue primeiro este encarregado a um aluno.');
    return a;
  }

  /** Folha do utilizador gerado: o que a secretaria entrega em papel (a palavra-passe só aparece agora). */
  async folhaUtilizador(uow, u, e, { utilizador, palavraPasse, nova }) {
    const base = await this.folha(uow, u, { ...e, telefone_normalizado: null, utilizador_id: true }, { codigo: null, expiraEm: null });
    return { ...base, tipo: 'utilizador', utilizador, palavraPasse, nova };
  }

  /** Cria a conta do encarregado sem telemóvel (dentro de uma transacção). */
  async criarUtilizadorEncarregado(uow, u, e, alunoId) {
    const aluno = await this.educandoDoUtilizador(uow, e, alunoId);
    const utilizador = await this.nomeUtilizadorEncarregado(uow, aluno.numero_processo);
    const palavraPasse = this.credenciais.gerarSenha();
    const id = await uow.inserirContaEncarregadoSemTelefone({
      escolaId: u.escolaId, nome: e.nome, utilizador, hash: await this.credenciais.gerarHash(palavraPasse),
    });
    await uow.ligarEncarregadoAConta(e.id, id);
    await uow.gastarCodigosDoEncarregado(e.id);
    uow.eventos.registar(new DadosAlterados(u, { entidade: 'encarregado', entidadeId: e.id, accao: 'utilizador_portal', depois: { utilizador } }));
    return this.folhaUtilizador(uow, u, e, { utilizador, palavraPasse, nova: false });
  }

  // ---------------------------------------------------------------------- Turmas e alunos

  /** Só a secretaria, a direcção e o director da turma tratam dos acessos dos encarregados de uma turma. */
  async turmaDosAcessos(u, turmaId) {
    const t = await this.repositorio.consultas.turma(turmaId, u.escolaId);
    if (!t) throw naoEncontrado('Turma');
    if (u.perfil === 'professor' && !u.turmasDirigidas.includes(t.id)) {
      throw proibido('Só o director de turma trata dos acessos dos encarregados desta turma.');
    }
    return t;
  }

  /** O aluno com a turma e o estado da conta, se for da escola (e, para o professor, da turma que dirige). */
  async alunoDosAcessos(u, alunoId) {
    const a = await this.repositorio.consultas.alunoComConta(alunoId, u.escolaId);
    if (!a || (u.perfil === 'professor' && !u.turmasDirigidas.includes(a.turma_id))) throw naoEncontrado('Aluno');
    return a;
  }

  /** Credenciais novas do aluno (n.º de processo e código): a conta fica logo activa. */
  async novoCodigoAluno(uow, u, aluno, cred) {
    await this.contaAluno(uow, { ...aluno, escola_id: u.escolaId }, cred);
    uow.eventos.registar(new DadosAlterados(u, { entidade: 'aluno', entidadeId: aluno.id, accao: 'codigo_acesso_portal' }));
    return {
      codigo: cred.codigo, expiraEm: null,
      aluno: { id: aluno.id, nome: aluno.nome, numeroProcesso: aluno.numero_processo, turma: aluno.turma, contaActiva: true },
    };
  }

  // ---------------------------------------------------------------------- Sessão

  /** Entra logo no portal depois de activar ou recuperar: a sessão e o código de recuperação novo. */
  async sessaoCom(id, codigoRecuperacao) {
    const u = await this.sessoes.carregarUtilizador(this.ligacao, id);
    return { ...this.sessoes.iniciarSessao(this.config, u), codigoRecuperacao };
  }
}
