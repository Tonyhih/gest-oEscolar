// Casos de uso do portal do encarregado e do aluno (Fase 3, RF50, RF51): raiz de composição do módulo.
// Só se mostra o que a escola já publicou. O que outros módulos usam (alunos da conta, propinas visíveis,
// resumo de uma matrícula) está em partilhado.js.
import { RepositorioPortal } from '../../repositorios/RepositorioPortal.js';
import { registar } from '../../repositorios/RepositorioAuditoria.js';
import { gerarHash, gerarPalavraPasseProvisoria } from '../../infra/seguranca/credenciais.js';
import { notaNecessaria } from '../../dominio/avaliacao/NotaNecessaria.js';
import { proximas } from '../provas/index.js';
import { fichaFinanceira } from '../financas/index.js';
import { dadosEscola } from '../cabecalho/index.js';
import { geradorPdf } from '../../pdf/gerador.js';
import { DarAcessoEncarregado, DarAcessoAluno } from './Contas.js';
import { Educandos, ResumoAluno, BoletimPdf } from './Resumo.js';

export { DarAcessoEncarregado, DarAcessoAluno, Educandos, ResumoAluno, BoletimPdf };
export { alunosPermitidos, exigirPropinasVisiveis, resumoMatricula } from './partilhado.js';

/** As dependências dos casos de uso do portal, sobre a ligação do pedido. */
export function dependenciasPortal(ligacao) {
  return {
    repositorio: new RepositorioPortal(ligacao, ligacao.contexto),
    ligacao,
    auditoria: { registar: (executor, u, registo) => registar(executor ?? ligacao, u, registo) },
    credenciais: { gerarHash, gerarPalavraPasseProvisoria },
    avaliacao: { notaNecessaria },
    provas: { proximas },
    financas: { fichaFinanceira },
    cabecalho: { dadosEscola },
    pdf: { boletim: geradorPdf(ligacao).boletim },
  };
}

/** Os casos de uso do portal de um pedido. Cada um é criado só quando é pedido. */
export function casosDeUsoPortal(ligacao) {
  const deps = dependenciasPortal(ligacao);
  return {
    get acessoEncarregado() { return new DarAcessoEncarregado(deps); },
    get acessoAluno() { return new DarAcessoAluno(deps); },
    get educandos() { return new Educandos(deps); },
    get resumo() { return new ResumoAluno(deps); },
    get boletim() { return new BoletimPdf(deps); },
  };
}
