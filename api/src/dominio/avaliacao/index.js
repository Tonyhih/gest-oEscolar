// Domínio da avaliação (fase 2 da arquitectura-alvo): regras de negócio em objectos, sem SQL nem HTTP.
export { RegimeAvaliacao, RegimeEnsinoGeral, RegimeTecnicoProfissional, RegimeDescritivo, RegimeEstagio, regimeDaTurma } from './regimes.js';
export { EscalaNotas } from './EscalaNotas.js';
export { EstadoTrimestre } from './EstadoTrimestre.js';
export { AcessoNotas, exigirLeituraDisciplina, exigirProfessorDaDisciplina } from './AcessoNotas.js';
export { LancamentoNotas } from './LancamentoNotas.js';
export { CorrecaoNota } from './CorrecaoNota.js';
export { RegraTransicao, decidirTransicao } from './RegraTransicao.js';
export { notaNecessaria } from './NotaNecessaria.js';
export { Pauta } from './Pauta.js';
export { arredondarNota, mediaArredondada, notaArredondadaOuNula, classificacaoFinalCurso } from './MediasCertificado.js';
export { AlteracoesNotas } from './AlteracoesNotas.js';
