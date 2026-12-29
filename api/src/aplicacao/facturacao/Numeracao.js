import { regra } from '../../dominio/partilhado/erros.js';
import { DadosFiscais, Serie } from '../../dominio/facturacao/index.js';
import { hojeEmAngola } from '../../util/relogio.js';

/**
 * Dá os números às facturas, sem saltos nem repetidos. Trabalha dentro da transacção de quem emite (uow): bloqueia a
 * linha da série, deixa quem chama emitir e gravar o documento, e avança a série. As emissões da mesma série passam
 * uma a uma; as de outras séries e de outras escolas não esperam. Se algo falhar, a transacção desfaz-se toda e o
 * mesmo número sai no documento seguinte.
 *
 * O bloqueio dura até ao fim da transacção: dentro de `emitir` só entra o que tem de ficar gravado com o documento.
 * Quem emitir em duas séries na mesma transacção fá-lo sempre pela mesma ordem, para duas emissões não se travarem.
 */
export class Numeracao {
  #uow;

  /** @param {import('../../repositorios/RepositorioFacturacao.js').ConsultasFacturacao} uow a unidade de trabalho da emissão */
  constructor(uow) { this.#uow = uow; }

  /**
   * @template T
   * @param {string} escolaId
   * @param {{ tipo: string, estabelecimentoId: string, contingencia?: boolean, formacao?: boolean, recuperacao?: boolean, dataDoPapel?: string|null }} uso
   *   dataDoPapel: a do documento, quando não é a de hoje (uma factura que já existia em papel)
   * @param {(emissao: { serie: Serie, serieId: string, momento: Date, data: string, escola: DadosFiscais }) => Promise<T>} emitir
   *   emite um só documento nesta série (DocumentoFiscal.emitir…) e grava-o; a data é a do servidor, em Luanda
   * @returns {Promise<T>}
   */
  async comNumero(escolaId, { tipo, estabelecimentoId, contingencia = false, formacao = false, recuperacao = false, dataDoPapel = null }, emitir) {
    // Fixos até ao fim: o NIF não muda entre escolher a série e gravar o documento
    const dados = await this.#uow.dadosFiscais(escolaId, { fixar: true });
    if (!dados) throw regra('Faltam os dados fiscais da escola.');
    if (!formacao) (await this.#uow.comunicacao.situacao(escolaId, dados)).exigirAberta();
    const ano = Number((dataDoPapel ?? hojeEmAngola((await this.#uow.agora()).getTime())).slice(0, 4));
    const linha = await this.#uow.serieParaEmitir(escolaId, { nif: dados.nif, ambiente: dados.ambiente, estabelecimentoId, tipo, ano, contingencia, formacao, recuperacao });
    if (!linha) throw regra(`Não há uma série aberta de ${tipo} de ${ano} para este estabelecimento.`);

    // A hora lê-se depois de ter a série: a de quem esperou por ela tem de ser posterior à do número anterior
    const momento = await this.#uow.agora();
    const data = dataDoPapel ?? hojeEmAngola(momento.getTime());
    const serie = Serie.daLinha(linha);
    serie.exigirQueSirva(tipo, data);
    serie.acertarRelogio(momento);
    const resultado = await emitir({ serie, serieId: linha.id, momento, data, escola: DadosFiscais.daLinha(dados) });
    if (serie.proximo !== linha.proximo + 1) throw new Error(`Cada emissão gasta um número da série, e esta gastou ${serie.proximo - linha.proximo}.`);
    await this.#uow.gravarUsoSerie(linha.id, escolaId, serie.usoParaLinha());
    // Saiu o último número: a que estiver à espera toma o lugar dela
    if (serie.esgotada) {
      serie.fechar();
      await this.#uow.gravarUsoSerie(linha.id, escolaId, serie.usoParaLinha());
    }
    return resultado;
  }
}
