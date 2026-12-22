import { proibido, regra } from '../partilhado/erros.js';

/**
 * Regras da estrutura de ensino (Fase 3, saíram de services/estrutura.js): trimestres do ano lectivo,
 * classes do catálogo nacional e a sua configuração de avaliação por omissão, coordenação de cursos.
 * Sem SQL nem HTTP. Princípio: responsabilidade única.
 */
export class RegrasEstrutura {
  /** Os trimestres são 1, 2 e 3, por ordem e sem sobreposição. Devolve-os ordenados. */
  static validarTrimestres(trimestres) {
    const ordenados = [...trimestres].sort((a, b) => a.numero - b.numero);
    if (ordenados.map((t) => t.numero).join() !== '1,2,3') throw regra('Indique os trimestres 1, 2 e 3.');
    for (const t of ordenados) if (t.fim <= t.inicio) throw regra(`O ${t.numero}.º trimestre termina antes de começar.`);
    for (let i = 1; i < 3; i += 1) {
      if (ordenados[i].inicio <= ordenados[i - 1].fim) throw regra('Os trimestres não se podem sobrepor.');
    }
    return ordenados;
  }

  /** As notas e as faltas estão partidas pelo ano (migração 026): com matrículas, o ano (AAAA) não muda. */
  static mudaOAno(designacaoActual, nova) {
    return Boolean(nova) && nova.slice(0, 4) !== designacaoActual.slice(0, 4);
  }

  /**
   * A classe existe no catálogo e o ramo serve para ela. O I Ciclo também tem o técnico-profissional (cursos
   * técnicos básicos da 7.ª à 9.ª, com plano curricular por curso); o Primário é só do ensino geral.
   */
  static exigirRamoDaClasse(codigo, ciclo, ramo) {
    if (codigo === '13' && ramo !== 'tecnico_profissional') throw regra('A 13.ª classe só existe no ensino técnico-profissional.');
    if (ciclo === 'primario' && ramo !== 'geral') throw regra('O Primário só tem o ramo geral.');
  }

  /** Configuração de avaliação por omissão segundo as regras confirmadas (00-enquadramento.md). */
  static configPorOmissao(codigo, ciclo) {
    const primario = ciclo === 'primario';
    return {
      escalaMaxima: primario ? 10 : 20,
      notaMinimaAprovacao: primario ? 5 : 10,
      minimoNegativa: primario ? 3.5 : 7,
      maxNegativas: 2,
      classeDeExame: ['6', '9', '12'].includes(codigo),
      avaliacaoQualitativa: codigo === 'INI',
      apenasEstagio: codigo === '13',
    };
  }

  /** Os pesos das avaliações contínuas mudaram? (então recalcula-se o MAC dos trimestres não publicados) */
  static pesosMudaram(novos, antigos) {
    return Boolean(novos) && novos.some((p, i) => p !== antigos?.[i]);
  }

  /** Um coordenador só altera os cursos que coordena e não muda o coordenador. */
  static exigirCoordenadorDoCurso(u, curso, novoCoordenador) {
    if (u.perfil !== 'coordenador') return;
    if (curso.coordenador_id !== u.id) throw proibido('Só pode alterar os cursos que coordena.');
    if (novoCoordenador && novoCoordenador !== u.id) throw proibido('Só o director muda o coordenador.');
  }

  /** Uma disciplina não se repete no mesmo plano. */
  static exigirDisciplinasUnicas(disciplinas) {
    if (new Set(disciplinas.map((d) => d.disciplina)).size !== disciplinas.length) {
      throw regra('Uma disciplina não se pode repetir no mesmo plano.');
    }
  }
}
