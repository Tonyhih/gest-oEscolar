import { naoEncontrado } from '../../middleware/erros.js';
import { lerAnexoDataUrl } from '../../util/anexo.js';
import { DadosAlterados } from '../../dominio/partilhado/eventos.js';

/** Tamanho máximo do pedido assinado (PDF ou fotografia, já reduzida no navegador). */
export const MAX_PEDIDO = 800000;

/** Valida o ficheiro do pedido assinado: { tipo, bytes }. */
export function lerPedidoAssinado(ficheiro) {
  return lerAnexoDataUrl(ficheiro, MAX_PEDIDO, {
    tipo: 'O pedido assinado tem de ser um PDF ou uma fotografia (JPEG, PNG ou WebP).',
    grande: 'O pedido assinado é grande demais (até 800 KB): digitalize-o com menos qualidade e tente de novo.',
    invalido: 'O ficheiro do pedido assinado não é válido.',
  });
}

/**
 * Base dos casos de uso do administrador da plataforma (Fase 3). Dependências (injecção manual pelo construtor):
 *   repositorio  RepositorioPlataforma da ligação do pedido (consultas e emTransaccao)
 *   ligacao      a ligação do pedido (cabeçalho dos documentos)
 *   credenciais  { gerarHash(texto), gerarPalavraPasseProvisoria() }
 *   tentativas   { chaveEntrada(tipo, valor), limparFalhas(c, chaves) }
 *   cabecalho    { dadosEscola(bd, escolaId) }
 *   pdf          { pedidoPalavraPasseDirector(d) }
 *   relogio      { hoje() }
 *   facturacao   { activas(ids) }  as escolas com o interruptor da facturação ligado; null sem a PJ Facturação (RF122)
 *
 * Auditoria (Fase 4, F4.2): os casos de uso registam o evento na unidade de trabalho (ou publicam-no com
 * repositorio.publicar, sem transacção) e o observador grava-o.
 *
 * Responsabilidade única: cada subclasse é uma operação. Inversão de dependências: sem SQL nem Express.
 */
export class CasoDeUsoPlataforma {
  constructor({ repositorio, ligacao, credenciais, tentativas, cabecalho, pdf, relogio, facturacao = null }) {
    Object.assign(this, { repositorio, ligacao, credenciais, tentativas, cabecalho, pdf, relogio, facturacao });
  }

  get consultas() { return this.repositorio.consultas; }

  async exigirEscola(consultas, escolaId, opcoes) {
    const escola = await consultas.escola(escolaId, opcoes);
    if (!escola) throw naoEncontrado('Escola');
    return escola;
  }

  /** Uma palavra-passe provisória nova e o seu hash. */
  async provisoria() {
    const palavraPasseProvisoria = this.credenciais.gerarPalavraPasseProvisoria();
    return { palavraPasseProvisoria, hash: await this.credenciais.gerarHash(palavraPasseProvisoria) };
  }

  /**
   * Regista o evento na unidade de trabalho com a escola como autor (não a plataforma): o observador grava-o na
   * auditoria da escola, para a direcção da escola ver o que mudou.
   */
  registarNaEscola(eventos, u, escolaId, registo) {
    return eventos.registar(new DadosAlterados({ id: u.id, escolaId }, registo));
  }
}
