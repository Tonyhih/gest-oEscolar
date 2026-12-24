/**
 * Regras do ecrã de entrada (Fase 3, domínio, sem base de dados nem bibliotecas). Responsabilidade única:
 * que opção aceita que perfis, como se lê o identificador escrito e quanto dura uma sessão.
 */

/** Nome de utilizador gerado da equipa da escola: 4 algarismos (5 ou 6 quando os de 4 se esgotarem), sem começar por 0. */
export const NOME_UTILIZADOR = /^[1-9]\d{3,5}$/;

/**
 * Uma sessão dura no máximo 7 dias desde a última entrada com a palavra-passe (ou o código de activação ou
 * de recuperação): renovar troca o token, mas não estende este limite. Fora dele, é preciso entrar de novo.
 */
export const SESSAO_MAXIMA_S = 7 * 24 * 60 * 60;

/**
 * Opções do ecrã de entrada e os perfis de conta que cada uma aceita: uma por cada conta que o director
 * cria (subdirectores, coordenação, secretaria, professores), mais o director, o aluno e o encarregado.
 * A administração da plataforma tem uma entrada só sua (a opção «plataforma», que não está no menu de opções do
 * ecrã de entrada): não entra por nenhuma outra, e essa não aceita nenhuma outra conta.
 */
export const ENTRADAS = {
  director: { opcao: 'Director', de: 'do director', perfis: ['director'] },
  subdirector_pedagogico: { opcao: 'Subdirector pedagógico', de: 'do subdirector pedagógico', perfis: ['subdirector_pedagogico'] },
  subdirector_administrativo: { opcao: 'Subdirector administrativo', de: 'do subdirector administrativo', perfis: ['subdirector_administrativo'] },
  coordenador: { opcao: 'Coordenador', de: 'da coordenação', perfis: ['coordenador'] },
  professor: { opcao: 'Professor', de: 'de um professor', perfis: ['professor'] },
  secretaria: { opcao: 'Secretária', de: 'da secretaria', perfis: ['secretaria'] },
  aluno: { opcao: 'Aluno', de: 'de um aluno', perfis: ['aluno'] },
  encarregado: { opcao: 'Encarregado', de: 'de um encarregado de educação', perfis: ['encarregado'] },
  plataforma: { opcao: 'Administração da plataforma', de: 'da administração da plataforma', perfis: ['admin_plataforma'] },
};

/** Contas da equipa da escola: entram com o utilizador (4 algarismos), o telemóvel ou o email. */
const EQUIPA_DA_ESCOLA = ['director', 'subdirector_pedagogico', 'subdirector_administrativo', 'coordenador', 'professor', 'secretaria'];

const MENSAGENS = {
  utilizador: 'Utilizador ou palavra-passe incorrectos.',
  email: 'Email ou palavra-passe incorrectos.',
  telefone: 'Telemóvel ou palavra-passe incorrectos.',
  processo: 'N.º de processo ou palavra-passe incorrectos.',
};

export const Entrada = {
  /**
   * Como foi escrito o identificador (email, utilizador, telefone ou processo). A mensagem de erro depende só
   * disto e da opção escolhida, nunca de a conta existir.
   * @param {(t: string) => boolean} telefoneValido
   */
  forma(identificador, perfil, telefoneValido) {
    if (identificador.includes('@')) return 'email';
    if (NOME_UTILIZADOR.test(identificador) && perfil !== 'aluno') return 'utilizador';
    // O encarregado sem telemóvel entra com o utilizador gerado (LDA-101-0008-01)
    if (perfil === 'encarregado' && (/[a-z]/i.test(identificador) || !telefoneValido(identificador))) return 'utilizador';
    return perfil === 'aluno' || /[a-z]/i.test(identificador) ? 'processo' : 'telefone';
  },

  /** A conta é da equipa da escola (tem o utilizador de 4 algarismos que os emails e as folhas lembram)? */
  daEquipa(perfilDaConta) { return EQUIPA_DA_ESCOLA.includes(perfilDaConta); },

  /**
   * Ordem de procura quando o identificador serve a várias contas (o telemóvel de um professor que também é
   * encarregado): primeiro as da opção escolhida, para a palavra-passe certa abrir a conta certa.
   */
  porOpcao(perfilEscolhido, contas) {
    const perfis = ENTRADAS[perfilEscolhido]?.perfis;
    if (!perfis) return contas;
    const daOpcao = (c) => perfis.includes(c.perfil);
    return [...contas.filter(daOpcao), ...contas.filter((c) => !daOpcao(c))];
  },

  /**
   * A conta pode ser procurada por esta opção? A administração da plataforma só entra pela opção «plataforma» (também
   * sem opção, como os clientes antigos, fica de fora) e essa opção só procura essas contas. As outras ficam fora da
   * procura antes de se comparar a palavra-passe: a resposta é a mesma de uma conta que não existe, e a entrada da
   * escola não revela que há outra.
   */
  contaDaOpcao(perfilEscolhido, perfilDaConta) {
    return (perfilEscolhido === 'plataforma') === (perfilDaConta === 'admin_plataforma');
  },

  /** A mensagem para credenciais erradas, conforme a forma do identificador. */
  mensagemCredenciaisErradas(forma) { return MENSAGENS[forma]; },

  /** O identificador como n.º de processo (só letras e algarismos, em maiúsculas). */
  processo(identificador) { return identificador.toUpperCase().replace(/[^A-Z0-9]/g, ''); },

  /** A conta pode entrar (activa e, se tiver escola, de uma escola activa)? */
  contaActiva(c) { return c.estado === 'activo' && (!c.escola_estado || c.escola_estado === 'activo'); },

  /**
   * A conta pode entrar pela opção escolhida? Devolve null se pode, ou a mensagem que indica a opção certa.
   * Só se verifica depois de a palavra-passe estar certa, para não revelar o perfil a quem não a conhece.
   */
  perfilErrado(perfilEscolhido, perfilDaConta) {
    if (!perfilEscolhido || ENTRADAS[perfilEscolhido].perfis.includes(perfilDaConta)) return null;
    const certa = Object.values(ENTRADAS).find((x) => x.perfis.includes(perfilDaConta));
    return `Esta conta não é ${ENTRADAS[perfilEscolhido].de}. Para entrar com ela, escolha a opção «${certa?.opcao ?? 'Director'}».`;
  },

  /**
   * Até quando pode valer o token: SESSAO_MAXIMA_S desde a entrada. Devolve null se esse limite já passou.
   */
  limiteDaSessao(desde, agora) {
    const limite = desde + SESSAO_MAXIMA_S;
    return limite <= agora ? null : limite;
  },
};
