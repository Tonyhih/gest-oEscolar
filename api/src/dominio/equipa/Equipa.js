import { proibido, regra } from '../partilhado/erros.js';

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
   * nos professores, n.º de agente ou email já registado ou repetido no ficheiro).
   * @param {{ nome: string, email?: string, perfil: string, numeroAgente?: string }[]} linhas
   * @param {{ agentes: string[], emails: string[] }} existentes  já registados, em minúsculas
   */
  static separarImportacao(linhas, { agentes, emails }) {
    const registadosA = new Set(agentes);
    const registadosE = new Set(emails);
    const vistosA = new Set();
    const vistosE = new Set();
    const aCriar = [];
    const recusadas = [];
    linhas.forEach((l, i) => {
      const a = l.numeroAgente?.toLowerCase();
      const e = l.email?.toLowerCase();
      let motivo = null;
      if (l.perfil === 'professor' && !a) motivo = 'Falta o n.º de agente.';
      else if (a && registadosA.has(a)) motivo = `O n.º de agente ${l.numeroAgente} já está registado.`;
      else if (a && vistosA.has(a)) motivo = `O n.º de agente ${l.numeroAgente} repete-se no ficheiro.`;
      else if (e && registadosE.has(e)) motivo = `O email ${l.email} já tem conta.`;
      else if (e && vistosE.has(e)) motivo = `O email ${l.email} repete-se no ficheiro.`;
      if (a) vistosA.add(a);
      if (e) vistosE.add(e);
      if (motivo) recusadas.push({ linha: i + 1, nome: l.nome, motivo });
      else aCriar.push({ ...l, linha: i + 1 });
    });
    return { aCriar, recusadas };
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
  static exigirOutraConta(u, id) {
    if (id === u.id) throw regra('A sua palavra-passe não é gerida: altere-a em «Palavra-passe».');
  }

  static exigirDirector(u) {
    if (u.perfil !== 'director') throw proibido('Só o director vê a lista de acessos.');
  }

  /** Uma linha da lista de acessos: sem palavras-passe, só se foi gerada pelo sistema ou escolhida. */
  static linhaDeAcesso(r) {
    return {
      nome: r.nome, perfil: NOMES_FUNCOES[r.perfil] ?? r.perfil, utilizador: r.nome_utilizador ?? '—', email: r.email,
      senha: r.senha_gerida ? 'Gerada' : 'Própria', gerida: r.senha_gerida, activo: r.estado === 'activo',
    };
  }
}
