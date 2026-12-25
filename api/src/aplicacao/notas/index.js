// Casos de uso das notas e pautas (fase 2 da arquitectura-alvo, docs/08). Cada pedido monta os seus,
// sobre a ligação do pedido (req.bd), que já está no ContextoEscola do utilizador.
import { RepositorioNotas } from '../../repositorios/RepositorioNotas.js';
import { disciplinasDaTurma, obterTurmaAcessivel } from '../turmas/acessoTurma.js';
import { publicador } from '../observadores/index.js';
import { ObterGrelhaNotas } from './ObterGrelhaNotas.js';
import { LancarNotas } from './LancarNotas.js';
import { LancarExames } from './LancarExames.js';
import { LancarDescritivas } from './LancarDescritivas.js';
import { PublicarTrimestre } from './PublicarTrimestre.js';
import { PublicarVariasTurmas } from './PublicarVariasTurmas.js';
import { CorrigirNota } from './CorrigirNota.js';
import { ObterPautaFinal, ObterPautaTrimestral } from './ObterPautas.js';
import { ExportarPautaFinal } from './ExportarPautaFinal.js';
import { acessoMestreDaTurma, refazerVotos } from '../conselho/votos.js';
import { hojeEmAngola } from '../../util/relogio.js';

export { ObterGrelhaNotas, LancarNotas, LancarExames, LancarDescritivas, PublicarTrimestre, PublicarVariasTurmas, CorrigirNota,
  ObterPautaTrimestral, ObterPautaFinal, ExportarPautaFinal };

/** As dependências dos casos de uso sobre a ligação do pedido (injecção manual). */
export function dependenciasNotas(ligacao) {
  return {
    // Os eventos das notas vão para a auditoria (F4.2) e a publicação avisa as famílias (F4.3), pelos observadores
    repositorio: new RepositorioNotas(ligacao, ligacao.contexto, { publicador }),
    turmas: {
      obterAcessivel: (u, turmaId) => obterTurmaAcessivel(ligacao, u, turmaId),
      disciplinas: (turma) => disciplinasDaTurma(ligacao, turma),
    },
    conselho: { acessoMestre: (turmaId) => acessoMestreDaTurma(ligacao, turmaId, hojeEmAngola()), refazerVotos },
  };
}

/** Os casos de uso das notas de um pedido. Cada um é criado só quando é pedido. */
export function casosDeUsoNotas(ligacao) {
  const deps = dependenciasNotas(ligacao);
  return {
    get obterGrelha() { return new ObterGrelhaNotas(deps); },
    get lancarNotas() { return new LancarNotas(deps); },
    get lancarExames() { return new LancarExames(deps); },
    get lancarDescritivas() { return new LancarDescritivas(deps); },
    get publicarTrimestre() { return new PublicarTrimestre(deps); },
    get publicarVariasTurmas() { return new PublicarVariasTurmas(deps); },
    get corrigirNota() { return new CorrigirNota(deps); },
    get pautaTrimestral() { return new ObterPautaTrimestral(deps); },
    get pautaFinal() { return new ObterPautaFinal(deps); },
    get exportarPautaFinal() { return new ExportarPautaFinal(deps); },
  };
}
