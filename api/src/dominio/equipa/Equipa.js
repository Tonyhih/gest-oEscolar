import { conflito, proibido, regra } from '../partilhado/erros.js';

/** Nomes das funções na lista de acessos. */
export const NOMES_FUNCOES = Object.freeze({
  director: 'Director(a)', subdirector_pedagogico: 'Subdir. pedagógico(a)',
  subdirector_administrativo: 'Subdir. administrativo(a)', secretaria: 'Secretaria',
  coordenador: 'Coordenador(a)', professor: 'Professor(a)',
});

/**
 * A equipa da escola gerida pelo director (Fase 3, saiu de services/utilizadores.js): importação da lista,
 * desactivar e reactivar contas, palavras-passe geridas e a lista de acessos. Sem SQL nem HTTP.
 */
export class Equipa {
  /**
   * Separa as linhas da importação: as que se criam e as recusadas, com o motivo (n.º de agente em falta
   * nos professores, n.º de agente, email ou telemóvel já registado ou repetido no ficheiro).
   * @param {{ nome: string, email?: string, telefone?: string, perfil: string, numeroAgente?: string }[]} linhas
   * @param {{ agentes: string[], emails: string[], telefones?: string[] }} existentes  já registados (agentes e
   *   emails em minúsculas; telemóveis normalizados, de contas da equipa)
   */
  static separarImportacao(linhas, { agentes, emails, telefones = [] }) {
    const registadosA = new Set(agentes);
    const registadosE = new Set(emails);
    const registadosT = new Set(telefones);
    const vistosA = new Set();
    const vistosE = new Set();
    const vistosT = new Set();
    const aCriar = [];
    const recusadas = [];
    linhas.forEach((l, i) => {
      const a = l.numeroAgente?.toLowerCase();
      const e = l.email?.toLowerCase();
      const t = l.telefone;
      let motivo = null;
      if (l.perfil === 'professor' && !a) motivo = 'Falta o n.º de agente.';
      else if (a && registadosA.has(a)) motivo = `O n.º de agente ${l.numeroAgente} já está registado.`;
      else if (a && vistosA.has(a)) motivo = `O n.º de agente ${l.numeroAgente} repete-se no ficheiro.`;
      else if (e && registadosE.has(e)) motivo = `O email ${l.email} já tem conta.`;
      else if (e && vistosE.has(e)) motivo = `O email ${l.email} repete-se no ficheiro.`;
      else if (t && registadosT.has(t)) motivo = `O telemóvel ${Equipa.telefoneLegivel(t)} já está noutra conta da equipa.`;
      else if (t && vistosT.has(t)) motivo = `O telemóvel ${Equipa.telefoneLegivel(t)} repete-se no ficheiro.`;
      if (a) vistosA.add(a);
      if (e) vistosE.add(e);
      if (t) vistosT.add(t);
      if (motivo) recusadas.push({ linha: i + 1, nome: l.nome, motivo });
      else aCriar.push({ ...l, linha: i + 1 });
    });
    return { aCriar, recusadas };
  }

  /** O número como as pessoas o escrevem: sem o 244 de Angola («923 456 789»). */
  static telefoneLegivel(t) {
    if (!t) return null;
    const d = /^244(9\d{8})$/.exec(t)?.[1];
    return d ? `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}` : `+${t}`;
  }

  /** Um telemóvel só pode estar numa conta da equipa (pode estar também numa de encarregado). */
  static exigirTelefoneLivre(telefone, ocupados) {
    if (telefone && ocupados.includes(telefone)) {
      throw conflito(`O telemóvel ${Equipa.telefoneLegivel(telefone)} já está noutra conta da equipa.`);
    }
  }

  /** O telemóvel com que se entra só se põe aqui nas contas da equipa; o do encarregado muda-se na ficha dele. */
  static exigirContaDaEquipa(conta) {
    if (['aluno', 'encarregado'].includes(conta.perfil)) {
      throw regra('O telemóvel só se põe aqui nas contas da equipa da escola; o do encarregado muda-se na ficha dele.');
    }
  }

  static exigirNaoSeDesactivar(u, id, estado) {
    if (id === u.id && estado === 'inactivo') throw regra('Não pode desactivar a sua própria conta.');
  }

  /** Um director antigo (desactivado ao mudar de director) não volta a entrar ao lado do director actual. */
  static exigirReactivacaoPermitida(antes, estado, haOutroDirector) {
    if (antes.perfil === 'director' && antes.estado !== 'activo' && estado === 'activo' && haOutroDirector) {
      throw regra('A escola já tem um director activo. Só a administração da plataforma muda o director.');
    }
  }

  /** A conta do próprio director não é gerida: ele muda a sua em «Palavra-passe». */
  /** «Por usar», «Gerada» ou «Própria» (ver linhaDeAcesso). */
  static estadoSenha(r) {
    if (r.trocar_palavra_passe) return 'Por usar';
    return r.senha_gerida ? 'Gerada' : 'Própria';
  }

  static exigirOutraConta(u, id) {
    if (id === u.id) throw regra('A sua palavra-passe não é gerida: altere-a em «Palavra-passe».');
  }

  static exigirDirector(u) {
    if (u.perfil !== 'director') throw proibido('Só o director vê a lista de acessos.');
  }

  /**
   * Uma linha da lista de acessos, sem palavras-passe: «Por usar» (gerada pelo sistema, a pessoa ainda não entrou),
   * «Gerada» (a pessoa entra com a que o sistema gerou) ou «Própria» (escolhida pela pessoa).
   */
  static linhaDeAcesso(r) {
    return {
      nome: r.nome, perfil: NOMES_FUNCOES[r.perfil] ?? r.perfil, utilizador: r.nome_utilizador ?? '—', telefone: Equipa.telefoneLegivel(r.telefone), email: r.email,
      senha: Equipa.estadoSenha(r), gerida: Boolean(r.senha_gerida || r.trocar_palavra_passe), activo: r.estado === 'activo',
    };
  }
}
