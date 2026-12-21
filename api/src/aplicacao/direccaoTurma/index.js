// Casos de uso do director de turma (Fase 3): raiz de composição do módulo. Cada pedido monta os seus sobre a
// ligação do pedido (req.bd), já no ContextoEscola do utilizador.
import { RepositorioDireccaoTurma, ConsultasDireccaoTurma } from '../../repositorios/RepositorioDireccaoTurma.js';
import { registar } from '../../repositorios/RepositorioAuditoria.js';
import { contexto } from '../cabecalho/index.js';
import { geradorPdf } from '../../pdf/gerador.js';
import { obterTurmaAcessivel } from '../turmas/acessoTurma.js';
import { naoEncontrado } from '../../dominio/partilhado/erros.js';
import { camel } from '../../util/sql.js';
import { PainelDirectorTurma, ContactosTurma, ListaReuniaoPdf } from './DireccaoTurma.js';

export { PainelDirectorTurma, ContactosTurma, ListaReuniaoPdf };
export { motivosDeRisco } from '../../dominio/direccaoTurma/index.js';

/** As dependências dos casos de uso do director de turma, sobre a ligação do pedido. */
export function dependenciasDireccaoTurma(ligacao) {
  return {
    repositorio: new RepositorioDireccaoTurma(ligacao, ligacao.contexto),
    turmas: { obterTurmaAcessivel: (u, turmaId) => obterTurmaAcessivel(ligacao, u, turmaId) },
    camel,
    ligacao,
    auditoria: { registar: (executor, u, r) => registar(executor ?? ligacao, u, r) },
    cabecalho: { contexto },
    pdf: { listaReuniaoPais: geradorPdf(ligacao).listaReuniaoPais },
  };
}

/** Os casos de uso do director de turma de um pedido. Cada um é criado só quando é pedido. */
export function casosDeUsoDireccaoTurma(ligacao) {
  const deps = dependenciasDireccaoTurma(ligacao);
  return {
    get painel() { return new PainelDirectorTurma(deps); },
    get contactos() { return new ContactosTurma(deps); },
    get listaReuniao() { return new ListaReuniaoPdf(deps); },
  };
}

/** Para o código de acesso: o director de turma só trata dos encarregados dos alunos que dirige. */
export async function exigirEncarregadoDaTurmaDirigida(bd, u, encarregadoId) {
  if (u.perfil !== 'professor') return;
  if (!(await ConsultasDireccaoTurma.de(bd).encarregadoNasTurmas(encarregadoId, u.turmasDirigidas))) throw naoEncontrado('Encarregado');
}
