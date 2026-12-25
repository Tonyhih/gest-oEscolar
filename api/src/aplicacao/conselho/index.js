// Casos de uso do conselho de notas e das vistas anuais (Fase 3): raiz de composição do módulo. Cada pedido
// monta os seus sobre a ligação do pedido (req.bd), já no ContextoEscola do utilizador.
import { RepositorioConselho } from '../../repositorios/RepositorioConselho.js';
import { publicador } from '../observadores/index.js';
import { decidirTransicao } from '../../dominio/avaliacao/RegraTransicao.js';
import { disciplinasDaTurma, obterTurmaAcessivel } from '../turmas/acessoTurma.js';
import { contexto } from '../cabecalho/index.js';
import { geradorPdf } from '../../pdf/gerador.js';
import { ehPedagogica } from '../../dominio/partilhado/perfis.js';
import { hojeEmAngola } from '../../util/relogio.js';
import {
  ObterConselho, AbrirConselho, ActualizarConselho, FecharConselho, ReabrirConselho, VotarConselho, ListarConselhos, LibertarConselho,
  RetirarLibertacao,
} from './Acta.js';
import {
  MiniPautaAnual, MiniPautaModeloPdf, VisaoUnica, VisaoUnicaPdf, RelatorioConselho, RelatorioConselhoPdf,
} from './Vistas.js';

export {
  ObterConselho, AbrirConselho, ActualizarConselho, FecharConselho, ReabrirConselho, VotarConselho, ListarConselhos, LibertarConselho,
  RetirarLibertacao, MiniPautaAnual, MiniPautaModeloPdf, VisaoUnica, VisaoUnicaPdf, RelatorioConselho, RelatorioConselhoPdf,
};

/** As dependências dos casos de uso do conselho, sobre a ligação do pedido. */
export function dependenciasConselho(ligacao) {
  const pdf = geradorPdf(ligacao);
  return {
    // Os eventos do conselho (acta, votos, exportações) vão para a auditoria pelo observador (F4.2)
    repositorio: new RepositorioConselho(ligacao, ligacao.contexto, { publicador }),
    ligacao,
    turmas: { obterTurmaAcessivel, disciplinasDaTurma },
    transicao: { decidirTransicao },
    documentos: { contexto, miniPautaModelo: pdf.miniPautaModelo, mapaGeralUnico: pdf.mapaGeralUnico, relatorioConselho: pdf.relatorioConselho },
    perfis: { ehPedagogica },
    relogio: { hojeEmAngola },
  };
}

/** Os casos de uso do conselho de um pedido. Cada um é criado só quando é pedido. */
export function casosDeUsoConselho(ligacao) {
  const deps = dependenciasConselho(ligacao);
  return {
    get obter() { return new ObterConselho(deps); },
    get abrir() { return new AbrirConselho(deps); },
    get actualizar() { return new ActualizarConselho(deps); },
    get fechar() { return new FecharConselho(deps); },
    get reabrir() { return new ReabrirConselho(deps); },
    get votar() { return new VotarConselho(deps); },
    get listar() { return new ListarConselhos(deps); },
    get libertar() { return new LibertarConselho(deps); },
    get retirarLibertacao() { return new RetirarLibertacao(deps); },
    get miniPautaAnual() { return new MiniPautaAnual(deps); },
    get miniPautaModeloPdf() { return new MiniPautaModeloPdf(deps); },
    get visaoUnica() { return new VisaoUnica(deps); },
    get visaoUnicaPdf() { return new VisaoUnicaPdf(deps); },
    get relatorio() { return new RelatorioConselho(deps); },
    get relatorioPdf() { return new RelatorioConselhoPdf(deps); },
  };
}

/** Para os documentos (ainda não migrados): a mini-pauta em PDF no modelo da escola. */
export const miniPautaModeloPdf = (bd, u, turmaId, disciplinaId, ate) =>
  casosDeUsoConselho(bd).miniPautaModeloPdf.executar(u, turmaId, disciplinaId, ate);
