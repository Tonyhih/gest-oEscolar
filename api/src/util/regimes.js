// Regras de avaliação de cada classe (ver migrations/015_regimes_avaliacao.sql).
//   Ensino geral: MAC, NPP e NPT; MT = (MAC + NPP + NPT) / 3.
//     Classe de exame, 3.º trimestre: só MAC; MT = MAC. Depois CAP, PF (exame) e CF = CAP × 0,4 + PF × 0,6.
//   Ensino técnico-profissional: MAC, CP1 e CP2 em todos os trimestres (guardadas em npp e npt);
//     MT = (MAC + CP1 + CP2) / 3. Classes normais: MF = média das MT; de exame: CAP, PF e CF.

/** A turma (linha da base de dados, com ramo e classe_de_exame) é do ensino técnico-profissional? */
export const ehTecnico = (turma) => turma.ramo === 'tecnico_profissional';

/** Neste trimestre só se lança o MAC (e a MT é o MAC)? */
export const soMac = (turma, trimestre) => Boolean(turma.classe_de_exame) && !ehTecnico(turma) && Number(trimestre) === 3;

/** Nomes das duas provas do trimestre: NPP e NPT no ensino geral, CP1 e CP2 no técnico. */
export const nomesProvas = (turma) => (ehTecnico(turma) ? ['CP1', 'CP2'] : ['NPP', 'NPT']);

/** Nome da média anual: CAP nas classes de exame, MF no técnico, MFD nas restantes. */
export const nomeMedia = (turma) => (turma.classe_de_exame ? 'CAP' : ehTecnico(turma) ? 'MF' : 'MFD');
