// Casos de uso da estrutura de ensino (Fase 3): raiz de composição do módulo. Cada pedido monta os seus
// sobre a ligação do pedido (req.bd), já no ContextoEscola do utilizador. As leituras partilhadas com
// outros módulos (ano activo, coordenação de cursos) estão em partilhado.js.
import { RepositorioEstrutura } from '../../repositorios/RepositorioEstrutura.js';
import { publicador } from '../observadores/index.js';
import { ListarAnos, CriarAno, ActualizarAno, ActivarAno, ListarProlongamentos, ProlongarTrimestreTurma } from './AnosLectivos.js';
import { CatalogoClasses, ListarClasses, CriarClasse, ActualizarClasse } from './Classes.js';
import { ListarCursos, CriarCurso, ActualizarCurso, ListarDisciplinas, CriarDisciplina, ActualizarDisciplina } from './CursosDisciplinas.js';
import { ListarPlanos, CriarPlano, SubstituirPlano } from './Planos.js';
import { ListarCursosDoCatalogo, ListarDisciplinasDoCatalogo, GrelhaDoCatalogo, GravarPlanoDoCatalogo, PrepararTurmaDoCatalogo } from './PlanosDoCatalogo.js';

export {
  ListarAnos, CriarAno, ActualizarAno, ActivarAno, ListarProlongamentos, ProlongarTrimestreTurma,
  CatalogoClasses, ListarClasses, CriarClasse, ActualizarClasse,
  ListarCursos, CriarCurso, ActualizarCurso, ListarDisciplinas, CriarDisciplina, ActualizarDisciplina,
  ListarPlanos, CriarPlano, SubstituirPlano,
  ListarCursosDoCatalogo, ListarDisciplinasDoCatalogo, GrelhaDoCatalogo, GravarPlanoDoCatalogo, PrepararTurmaDoCatalogo,
};
export { anoActivo, verificarCoordenacao } from './partilhado.js';

/** As dependências dos casos de uso da estrutura, sobre a ligação do pedido. */
export function dependenciasEstrutura(ligacao) {
  return {
    // Os eventos da estrutura vão para a auditoria pelo observador, na mesma transacção (F4.2)
    repositorio: new RepositorioEstrutura(ligacao, ligacao.contexto, { publicador }),
  };
}

/** Os casos de uso da estrutura de um pedido. Cada um é criado só quando é pedido. */
export function casosDeUsoEstrutura(ligacao) {
  const deps = dependenciasEstrutura(ligacao);
  const novo = (Classe) => new Classe(deps);
  return {
    get listarAnos() { return novo(ListarAnos); },
    get criarAno() { return novo(CriarAno); },
    get actualizarAno() { return novo(ActualizarAno); },
    get activarAno() { return novo(ActivarAno); },
    get listarProlongamentos() { return novo(ListarProlongamentos); },
    get prolongarTrimestreTurma() { return novo(ProlongarTrimestreTurma); },
    get catalogo() { return novo(CatalogoClasses); },
    get listarClasses() { return novo(ListarClasses); },
    get criarClasse() { return novo(CriarClasse); },
    get actualizarClasse() { return novo(ActualizarClasse); },
    get listarCursos() { return novo(ListarCursos); },
    get criarCurso() { return novo(CriarCurso); },
    get actualizarCurso() { return novo(ActualizarCurso); },
    get listarDisciplinas() { return novo(ListarDisciplinas); },
    get criarDisciplina() { return novo(CriarDisciplina); },
    get actualizarDisciplina() { return novo(ActualizarDisciplina); },
    get listarPlanos() { return novo(ListarPlanos); },
    get criarPlano() { return novo(CriarPlano); },
    get substituirPlano() { return novo(SubstituirPlano); },
    get cursosDoCatalogo() { return novo(ListarCursosDoCatalogo); },
    get disciplinasDoCatalogo() { return novo(ListarDisciplinasDoCatalogo); },
    get grelhaDoCatalogo() { return novo(GrelhaDoCatalogo); },
    get gravarPlanoDoCatalogo() { return novo(GravarPlanoDoCatalogo); },
    get prepararTurmaDoCatalogo() { return novo(PrepararTurmaDoCatalogo); },
  };
}
