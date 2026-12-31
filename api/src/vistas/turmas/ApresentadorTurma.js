import { camel } from '../../util/sql.js';
import { regimeDaTurma } from '../../dominio/avaliacao/regimes.js';

const TURNOS = { manha: 'Manhã', tarde: 'Tarde', noite: 'Noite' };

/**
 * A turma como a API a devolve (Fase 3, saiu de services/turmas.js): designação completa e a configuração
 * de avaliação da classe num objecto, com as colunas da grelha de cada trimestre vindas do regime (F0.9).
 * Responsabilidade única: só formata; não lê nem decide.
 */
export const ApresentadorTurma = {
  json(t) {
    const regime = regimeDaTurma(t);
    const {
      designacaoCurta, cursoSigla, escalaMaxima, notaMinimaAprovacao, minimoNegativa, maxNegativas,
      classeDeExame, avaliacaoQualitativa, apenasEstagio, pesosAc, ramo, classeOrdem, classeCiclo, classeCodigo, escolaId, ...turma
    } = camel(t);
    return {
      ...turma,
      designacao: [designacaoCurta, cursoSigla, TURNOS[t.turno]].filter(Boolean).join(' – '),
      avaliacao: { escalaMaxima, notaMinimaAprovacao, minimoNegativa, maxNegativas, classeDeExame, avaliacaoQualitativa, apenasEstagio,
                   pesosAc, ramo, tecnico: ramo === 'tecnico_profissional',
                   nomeMedia: regime.nomeMedia, grelhas: [1, 2, 3].map((n) => regime.grelhaDoTrimestre(n)) },
    };
  },
};
