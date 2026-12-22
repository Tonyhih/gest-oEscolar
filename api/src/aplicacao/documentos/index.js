// Casos de uso dos documentos oficiais (Fase 3): raiz de composição do módulo. Cada pedido monta os seus
// sobre a ligação do pedido (req.bd), já no ContextoEscola do utilizador. Mini-pautas, pautas e termo em
// PDF; certificados e declarações numerados; reimpressão do que foi emitido.
import { RepositorioDocumentos } from '../../repositorios/RepositorioDocumentos.js';
import { publicador } from '../observadores/index.js';
import { decidirTransicao } from '../../dominio/avaliacao/RegraTransicao.js';
import { disciplinasDaTurma, obterTurmaAcessivel } from '../turmas/acessoTurma.js';
import { obterAluno } from '../pessoas/partilhado.js';
import { notasDaClasse } from '../historico/index.js';
import { resumoMatricula } from '../portal/partilhado.js';
import { contexto, dadosEscola, hoje } from '../cabecalho/index.js';
import { geradorPdf } from '../../pdf/gerador.js';
import { ApresentadorPauta } from '../../vistas/notas/ApresentadorPauta.js';
import { casosDeUsoNotas } from '../notas/index.js';
import { casosDeUsoConselho } from '../conselho/index.js';
import { MiniPautaTrimestre, PautaPdf } from './Pautas.js';
import { TermoPdf, TermoExamePdf } from './Termo.js';
import { FinalistasDiploma } from './Diplomas.js';
import { PreviaCertificado, EmitirCertificado } from './Certificados.js';
import { EmitirDeclaracao } from './Declaracoes.js';
import { ObterDocumento, ListarDocumentos, DocumentoPdf } from './Emitidos.js';
import { catalogoDocumentos } from './catalogo.js';
import { randomBytes } from 'node:crypto';
import { urlApp } from '../../infra/email/index.js';

export { FinalistasDiploma };
export { MiniPautaTrimestre, PautaPdf, TermoPdf, TermoExamePdf, PreviaCertificado, EmitirCertificado, EmitirDeclaracao, ObterDocumento, ListarDocumentos, DocumentoPdf };

/** As dependências dos casos de uso dos documentos, sobre a ligação do pedido. */
export function dependenciasDocumentos(ligacao) {
  const pdf = geradorPdf(ligacao);
  const notas = casosDeUsoNotas(ligacao);
  return {
    // Os eventos dos documentos (emissões e termo) vão para a auditoria pelo observador (F4.2)
    repositorio: new RepositorioDocumentos(ligacao, ligacao.contexto, { publicador }),
    ligacao,
    alunos: { obterAluno },
    turmas: { obterTurmaAcessivel, disciplinasDaTurma },
    notas: {
      obterGrelha: (u, args) => notas.obterGrelha.executar(u, args),
      pautaTrimestral: (u, args) => notas.pautaTrimestral.executar(u, args),
      pautaFinal: (u, args) => notas.pautaFinal.executar(u, args),
      apresentarPauta: (p) => ApresentadorPauta.json(p),
    },
    conselho: {
      miniPautaModeloPdf: (u, turmaId, disciplinaId, ate) =>
        casosDeUsoConselho(ligacao).miniPautaModeloPdf.executar(u, turmaId, disciplinaId, ate),
    },
    historico: { notasDaClasse },
    portal: { resumoMatricula },
    transicao: { decidirTransicao },
    cabecalho: { contexto, dadosEscola, hoje },
    pdf: {
      pauta: pdf.pauta, termo: pdf.termo, termoExame: pdf.termoExame, certificado: pdf.certificado, declaracao: pdf.declaracao,
      finalistasDiploma: pdf.finalistasDiploma,
    },
    catalogo: catalogoDocumentos,
    // O QR abre a página pública de verificação no front-end (endereço configurado em APP_URL)
    verificacao: { aleatorio: (n) => randomBytes(n), endereco: (codigo) => `${urlApp()}/#/verificar/${codigo}` },
  };
}

/** Os casos de uso dos documentos de um pedido. Cada um é criado só quando é pedido. */
export function casosDeUsoDocumentos(ligacao) {
  const deps = dependenciasDocumentos(ligacao);
  return {
    get miniPauta() { return new MiniPautaTrimestre(deps); },
    get pautaPdf() { return new PautaPdf(deps); },
    get termo() { return new TermoPdf(deps); },
    get termoExame() { return new TermoExamePdf(deps); },
    get finalistas() { return new FinalistasDiploma(deps); },
    get previaCertificado() { return new PreviaCertificado(deps); },
    get emitirCertificado() { return new EmitirCertificado(deps); },
    get emitirDeclaracao() { return new EmitirDeclaracao(deps); },
    get obter() { return new ObterDocumento(deps); },
    get listar() { return new ListarDocumentos(deps); },
    get pdf() { return new DocumentoPdf(deps); },
  };
}

/** Para o NotasController: a pauta da turma em PDF (de um trimestre ou a final). */
export const pautaPdf = (bd, u, turmaId, trimestre) => casosDeUsoDocumentos(bd).pautaPdf.executar(u, turmaId, trimestre);
