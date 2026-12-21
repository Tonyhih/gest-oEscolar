import { naoEncontrado, proibido, regra } from '../partilhado/erros.js';

/**
 * Estágio e Trabalho de Fim de Curso da 13.ª classe (Fase 3, domínio, RF40–RF43). Responsabilidade única: quem
 * pode lançar o quê e a validade das datas e das notas.
 */

/** A secretaria e o subdirector administrativo gerem os dados do estágio, não as notas. */
export const ADMINISTRATIVOS = ['secretaria', 'subdirector_administrativo'];

export const Estagio = {
  /** RF40: só alunos com matrícula activa numa turma da 13.ª classe (apenas estágio). */
  exigirMatriculaComEstagio(m) {
    if (!m) throw naoEncontrado('Matrícula');
    if (!m.apenas_estagio) throw regra('O estágio só existe na 13.ª classe do ensino técnico-profissional.');
    if (m.estado !== 'activa') throw regra('A matrícula não está activa.');
  },

  exigirDatas(inicio, fim) {
    if (fim && fim < inicio) throw regra('O estágio não pode terminar antes de começar.');
  },

  existe(e) { if (!e) throw naoEncontrado('Estágio'); },

  /** O coordenador só gere os estágios dos cursos que coordena. */
  exigirCoordenacao(coordena) {
    if (!coordena) throw proibido('Só pode gerir os estágios dos cursos que coordena.');
  },

  /** RF41: a nota do estágio (0–20) é lançada pela coordenação ou pela direcção, não pela parte administrativa. */
  exigirPodeLancarNota(perfil, d) {
    if (d.nota !== undefined && ADMINISTRATIVOS.includes(perfil)) throw proibido('A nota do estágio é lançada pela coordenação.');
  },

  /** As datas depois da alteração: undefined mantém a gravada; null apaga o fim. */
  datasDepois(e, d) {
    return { inicio: d.inicio ?? e.inicio, fim: d.fim === undefined ? e.fim : d.fim };
  },

  /** RF42, RF43: o TFC é da coordenação; a nota da defesa exige a data da defesa. */
  exigirPodeGerirTfc(perfil) {
    if (ADMINISTRATIVOS.includes(perfil)) throw proibido('O TFC é gerido pela coordenação.');
  },

  dataDaDefesa(e, d) {
    const dataDefesa = d.dataDefesa ?? e.tfc_data_defesa;
    if (d.nota !== undefined && d.nota !== null && !dataDefesa) throw regra('Indique a data da defesa antes de lançar a nota do TFC.');
    return dataDefesa;
  },
};
