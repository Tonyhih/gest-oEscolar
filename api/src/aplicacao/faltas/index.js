// Casos de uso das faltas (Fase 3): raiz de composição do módulo. Cada pedido monta os seus sobre a ligação
// do pedido (req.bd), já no ContextoEscola do utilizador.
import { RepositorioFaltas } from '../../repositorios/RepositorioFaltas.js';
import { registar } from '../../repositorios/RepositorioAuditoria.js';
import { verificarFaltas, faltaDisciplinar } from '../avisos/index.js';
import { obterTurmaAcessivel, exigirProfessorDaDisciplina } from '../turmas/acessoTurma.js';
import { MarcarFaltas, ListarFaltas, JustificarFalta, ResumoFaltas, MarcarFaltaDisciplinar, AnularFaltaDisciplinar } from './Faltas.js';

export { MarcarFaltas, ListarFaltas, JustificarFalta, ResumoFaltas, MarcarFaltaDisciplinar, AnularFaltaDisciplinar };

/** As dependências dos casos de uso das faltas, sobre a ligação do pedido. */
export function dependenciasFaltas(ligacao) {
  return {
    repositorio: new RepositorioFaltas(ligacao, ligacao.contexto),
    ligacao,
    auditoria: { registar: (executor, u, registo) => registar(executor ?? ligacao, u, registo) },
    avisos: { verificarFaltas, faltaDisciplinar },
    turmas: { obterTurmaAcessivel, exigirProfessorDaDisciplina },
    relogio: { hoje: () => new Date().toISOString().slice(0, 10) },
  };
}

/** Os casos de uso das faltas de um pedido. Cada um é criado só quando é pedido. */
export function casosDeUsoFaltas(ligacao) {
  const deps = dependenciasFaltas(ligacao);
  return {
    get marcar() { return new MarcarFaltas(deps); },
    get listar() { return new ListarFaltas(deps); },
    get justificar() { return new JustificarFalta(deps); },
    get resumo() { return new ResumoFaltas(deps); },
    get disciplinar() { return new MarcarFaltaDisciplinar(deps); },
    get anularDisciplinar() { return new AnularFaltaDisciplinar(deps); },
  };
}
