// Casos de uso de apagar o que se criou nos painéis da direcção (Fase 3): raiz de composição do módulo. Cada
// pedido monta os seus sobre a ligação do pedido (req.bd), já no ContextoEscola do utilizador.
import { RepositorioApagar } from '../../repositorios/RepositorioApagar.js';
import { registar } from '../../repositorios/RepositorioAuditoria.js';
import { verificarCoordenacao } from '../estrutura/partilhado.js';
import { camel } from '../../util/sql.js';
import {
  ApagarTurma, ApagarConta, ApagarAno, ApagarClasse, ApagarCurso, ApagarDisciplina, ApagarPlano, ApagarRubrica,
} from './Apagar.js';

export { ApagarTurma, ApagarConta, ApagarAno, ApagarClasse, ApagarCurso, ApagarDisciplina, ApagarPlano, ApagarRubrica };

/** As dependências dos casos de uso de apagar, sobre a ligação do pedido. */
export function dependenciasApagar(ligacao) {
  return {
    repositorio: new RepositorioApagar(ligacao, ligacao.contexto),
    auditoria: { registar: (executor, u, r) => registar(executor ?? ligacao, u, r) },
    coordenacao: { verificar: (u, cursoId) => verificarCoordenacao(ligacao, u, cursoId) },
    camel,
  };
}

/** Os casos de uso de apagar de um pedido. Cada um é criado só quando é pedido. */
export function casosDeUsoApagar(ligacao) {
  const deps = dependenciasApagar(ligacao);
  return {
    get turma() { return new ApagarTurma(deps); },
    get utilizador() { return new ApagarConta(deps); },
    get ano() { return new ApagarAno(deps); },
    get classe() { return new ApagarClasse(deps); },
    get curso() { return new ApagarCurso(deps); },
    get disciplina() { return new ApagarDisciplina(deps); },
    get plano() { return new ApagarPlano(deps); },
    get rubrica() { return new ApagarRubrica(deps); },
  };
}
