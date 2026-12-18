// Atalhos sobre os regimes de avaliação do domínio (src/dominio/avaliacao/regimes.js), para os módulos
// ainda não migrados. As regras de cada classe estão em migrations/015_regimes_avaliacao.sql e no domínio.
import { regimeDaTurma } from '../dominio/avaliacao/regimes.js';

/** A turma (linha da base de dados, com ramo e classe_de_exame) é do ensino técnico-profissional? */
export const ehTecnico = (turma) => regimeDaTurma(turma).tecnico;

/** Neste trimestre só se lança o MAC (e a MT é o MAC)? */
export const soMac = (turma, trimestre) => regimeDaTurma(turma).soMac(trimestre);

/** Nomes das duas provas do trimestre: NPP e NPT no ensino geral, CP1 e CP2 no técnico. */
export const nomesProvas = (turma) => regimeDaTurma(turma).nomesProvas;

/** Nome da média anual: CAP nas classes de exame, MF no técnico, MFD nas restantes. */
export const nomeMedia = (turma) => regimeDaTurma(turma).nomeMedia;
