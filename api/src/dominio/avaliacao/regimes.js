import { regra } from '../partilhado/erros.js';

/**
 * Regimes de avaliação (padrão Strategy, docs/08-arquitectura-alvo.md, D2). Cada classe sabe o que se lança
 * e como se chamam as notas; substitui os `if` sobre `avaliacao_qualitativa`, `apenas_estagio`, `ramo` e
 * `classe_de_exame` espalhados pelos serviços. As médias (MT, MFD, CF) continuam a ser calculadas pela
 * vista v_resultados_disciplina, em numeric, para não haver duas fórmulas diferentes.
 *
 *   Ensino geral: MAC, NPP e NPT; MT = (MAC + NPP + NPT) / 3. Classe de exame, 3.º trimestre: só MAC.
 *   Técnico-profissional: MAC, CP1 e CP2 em todos os trimestres (guardadas em npp e npt).
 *   Iniciação: avaliação descritiva, sem notas. 13.ª classe: só estágio e TFC.
 */
export class RegimeAvaliacao {
  #tecnico;
  #classeDeExame;

  constructor({ tecnico = false, classeDeExame = false } = {}) {
    this.#tecnico = Boolean(tecnico);
    this.#classeDeExame = Boolean(classeDeExame);
    if (new.target === RegimeAvaliacao) throw new TypeError('Use um dos regimes concretos (regimeDaTurma).');
  }

  get tecnico() { return this.#tecnico; }
  get classeDeExame() { return this.#classeDeExame; }
  /** Tem notas numéricas por disciplina? */
  get notasNumericas() { return true; }
  /** A avaliação é descritiva (Iniciação)? */
  get avaliacaoDescritiva() { return false; }
  /** Só estágio e TFC (13.ª classe)? */
  get soEstagio() { return false; }
  /** Neste trimestre só se lança o MAC (e a MT é o MAC)? */
  /** @param {number} [_trimestre] */
  soMac(_trimestre) { return false; }
  /** Nomes das duas provas do trimestre. */
  get nomesProvas() { return this.#tecnico ? ['CP1', 'CP2'] : ['NPP', 'NPT']; }
  /** Nome da média anual: CAP nas classes de exame, MF no técnico, MFD nas restantes. */
  get nomeMedia() { return this.#classeDeExame ? 'CAP' : this.#tecnico ? 'MF' : 'MFD'; }

  /**
   * A grelha de notas de um trimestre: as colunas que se lançam (AV1–AV5, as duas provas e, no fim do ano
   * das classes de exame, a PF), se a MT é só o MAC (soMac) e se há CAP, PF e CF (fimDoAno). Os ecrãs de
   * notas usam isto em vez de decidirem as colunas sozinhos (F0.9).
   */
  grelhaDoTrimestre(trimestre) {
    const numero = Number(trimestre);
    const soMac = this.soMac(numero);
    const fimDoAno = this.#classeDeExame && numero === 3;
    const provas = soMac ? [] : this.#tecnico
      ? [{ nome: 'CP1', campo: 'npp', titulo: '1.ª prova do professor' }, { nome: 'CP2', campo: 'npt', titulo: '2.ª prova do professor' }]
      : [{ nome: 'NPP', campo: 'npp', titulo: 'Prova do professor' }, { nome: 'NPT', campo: 'npt', titulo: 'Prova trimestral' }];
    return {
      trimestre: numero, soMac, fimDoAno,
      colunas: [
        ...[1, 2, 3, 4, 5].map((k) => ({ nome: `AV${k}`, campo: `ac${k}`, titulo: `Avaliação contínua ${k}` })),
        ...provas,
        ...(fimDoAno ? [{ nome: 'PF', campo: 'exame', titulo: 'Prova final (exame)' }] : []),
      ],
    };
  }

  /** RN12 e RN16: só se lançam notas numéricas onde as há. */
  exigirNotasNumericas() {}
  /** RF33: a avaliação descritiva só existe na Iniciação. */
  exigirDescritiva() { throw regra('A avaliação descritiva só existe na Iniciação.'); }
  /** RF27: exame só nas classes de exame. */
  exigirExame() {
    if (!this.#classeDeExame) throw regra('Esta classe não é classe de exame (só a 6.ª, a 9.ª e a 12.ª).');
  }
  /** RF30: há notas trimestrais para publicar? */
  exigirNotasTrimestrais() {}
}

export class RegimeEnsinoGeral extends RegimeAvaliacao {
  soMac(trimestre) { return this.classeDeExame && Number(trimestre) === 3; }
}

export class RegimeTecnicoProfissional extends RegimeAvaliacao {}

export class RegimeDescritivo extends RegimeAvaliacao {
  get notasNumericas() { return false; }
  get avaliacaoDescritiva() { return true; }
  exigirNotasNumericas() { throw regra('Na Iniciação a avaliação é descritiva, sem notas numéricas.'); }
  exigirDescritiva() {}
}

export class RegimeEstagio extends RegimeAvaliacao {
  get notasNumericas() { return false; }
  get soEstagio() { return true; }
  exigirNotasNumericas() { throw regra('A 13.ª classe é só de estágio e TFC, sem notas de disciplinas.'); }
  exigirNotasTrimestrais() { throw regra('A 13.ª classe não tem notas trimestrais para publicar.'); }
}

/** O regime de uma turma (linha da base de dados com os campos da classe). */
export function regimeDaTurma(turma) {
  const dados = { tecnico: turma.ramo === 'tecnico_profissional', classeDeExame: turma.classe_de_exame };
  if (turma.avaliacao_qualitativa) return new RegimeDescritivo(dados);
  if (turma.apenas_estagio) return new RegimeEstagio(dados);
  return dados.tecnico ? new RegimeTecnicoProfissional(dados) : new RegimeEnsinoGeral(dados);
}
