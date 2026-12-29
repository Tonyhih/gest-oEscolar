import { EstadoDocumentoFiscal, Espera, MotivoDeParagem } from '../../../dominio/facturacao/index.js';

/** Um pedido acabado de fazer que a AGT diz estar fora do prazo: o relógio daqui (ou o dela) está errado, e repetir não resolve. */
const RECENTE_SEGUNDOS = 60 * 60;
/** Um documento que volta para trás tantas vezes precisa de alguém que o veja. */
const DEVOLUCOES_MAXIMO = 5;

const nomeDe = (d) => (d.tipo === 'NC' ? 'a nota de crédito' : 'a factura');
const resumido = (erros) => erros.map(({ codigo, descricao }) => ({ codigo, descricao }));

/**
 * Guarda o que a AGT respondeu a um envio, numa só transacção, e decide o que acontece aos documentos:
 *
 * - aceite: ficam «enviados» e pergunta-se o resultado daí a pouco;
 * - decididos: válido, válido com um aviso, ou rejeitado, cada um com os erros que a AGT deu. Quando ela valida a nota de
 *   crédito que anula uma factura, é aí que a factura fica anulada;
 * - o pedido recusado ou cancelado inteiro: voltam à fila com o mesmo número, ou ficam parados se for preciso alguém agir;
 * - sem resposta: o envio fica como está e repete-se igual, cada vez com mais tempo de espera.
 *
 * Guarda também quando é que a AGT respondeu. Se ela não recebe facturas há mais de uma hora, começa a contingência; termina à
 * primeira entrega a que ela responda.
 *
 * Nunca adivinha: um documento de que a AGT não falou continua «enviado» e volta-se a perguntar.
 */
export class RegistarResposta {
  #repositorio;

  /** @param {{ repositorio: import('../../../repositorios/RepositorioEnviosFiscais.js').RepositorioEnviosFiscais }} dependencias */
  constructor({ repositorio }) { this.#repositorio = repositorio; }

  /**
   * @param {string} escolaId
   * @param {{ id: string, chave_id: string, reserva: string }} reservado o envio, como ConsultasEnviosFiscais.reservar o deu
   * @param {any} resposta a da LigacaoAgt, ou { tipo: 'chave_trocada' }
   * @returns {Promise<{ estado: string, avisos: string[] }|null>} avisos: o que a equipa deve saber, sem dados de ninguém; null se a reserva passou a outro
   */
  executar(escolaId, reservado, resposta) {
    return this.#repositorio.emTransaccao(async (uow) => {
      // A chave antes do envio e dos documentos, pela mesma ordem de GuardarChave
      const { emVigor } = await uow.chaves.fixar(reservado.chave_id, escolaId);
      const envio = await uow.envios.bloquear(reservado.id, escolaId, reservado.reserva);
      if (!envio) return null;
      const accao = { uow, escolaId, envio, chaveVale: emVigor, avisos: [] };
      const estado = await this.#registar(accao, resposta);
      await this.#comunicacao(accao, resposta);
      return { estado, avisos: accao.avisos };
    });
  }

  async #comunicacao({ uow: { comunicacao }, escolaId, envio, avisos }, { tipo }) {
    if (tipo === 'chave_trocada') return;
    const entrega = envio.estado === 'por_entregar';
    if (tipo !== 'sem_resposta') {
      await comunicacao.respondeu(escolaId, envio, { entrega });
      if (entrega && await comunicacao.terminar(escolaId, envio)) avisos.push('a AGT voltou a receber facturas: acabou a contingência');
    } else if (entrega) {
      const situacao = await comunicacao.situacao(escolaId, envio);
      if (situacao.contingenciaPorRegistar && await comunicacao.comecar(escolaId, envio, situacao.ultimaEntrega)) {
        avisos.push('a AGT não recebe facturas há mais de uma hora: as seguintes saem em contingência, e o director tem de a informar');
      }
    }
  }

  async #registar(a, r) {
    switch (r.tipo) {
      case 'aceite': return this.#aceitar(a, r);
      case 'resultado': return this.#decidir(a, r);
      case 'recusado': return this.#recusar(a, r);
      case 'cancelado': return this.#cancelar(a);
      case 'chave_trocada': return this.#devolver(a, { estado: 'recusado', falha: 'A escola trocou a chave antes de o envio seguir.' });
      case 'consulta_recusada': return this.#perguntaRecusada(a, r);
      case 'espera': return this.#adiar(a, null);
      case 'sem_resposta': return this.#adiar(a, r.falha);
      default: throw new TypeError(`Resposta da AGT desconhecida: ${r.tipo}`);
    }
  }

  async #aceitar({ uow, escolaId, envio }, { referencia }) {
    for (const d of await uow.envios.porDecidir(envio.id, escolaId)) await uow.envios.estadoDoDocumento(d.id, escolaId, EstadoDocumentoFiscal.de(d.estado).enviar().valor);
    await uow.envios.aceitar(envio.id, escolaId, { referencia, segundos: Espera.consulta.depoisDe(1) });
    return 'aceite';
  }

  async #adiar({ uow, escolaId, envio }, falha, validos = 0) {
    const segundos = envio.estado === 'por_entregar' ? Espera.entrega.depoisDe(envio.entregas) : Espera.consulta.depoisDe(envio.consultas + 1);
    await uow.envios.adiar(envio.id, escolaId, { segundos, falha, validos });
    return envio.estado;
  }

  // ------------------------------------------------------------------ Decididos

  async #decidir(a, { documentos }) {
    const { uow, escolaId, envio, avisos } = a;
    const respostas = new Map(documentos.map((d) => [d.numero, d]));
    let faltam = 0;
    let validos = 0;
    const paragens = [];
    for (const d of await uow.envios.porDecidir(envio.id, escolaId)) {
      const r = respostas.get(d.numero);
      if (!r || r.resultado === 'repetido') { faltam += 1; continue; }
      const estado = EstadoDocumentoFiscal.de(d.estado);
      await uow.envios.estadoDoDocumento(d.id, escolaId, (r.resultado === 'rejeitado' ? estado.rejeitar() : estado.validar()).valor);
      await uow.envios.decidir(envio.id, d.id, escolaId, { resultado: r.resultado, erros: resumido(r.erros) });
      if (r.resultado === 'rejeitado') {
        avisos.push(`a AGT rejeitou ${nomeDe(d)} ${d.numero} (${r.erros.map((e) => e.codigo).join(', ')})`);
        paragens.push(...r.erros.filter((e) => e.motivo && e.motivo !== 'prazo').map((e) => ({ ...e, serieId: d.serie_id })));
      } else {
        validos += 1;
        if (r.resultado === 'valido_com_aviso') avisos.push(`a AGT aceitou ${nomeDe(d)} ${d.numero} com penalização`);
        if (d.natureza === 'anulacao') await this.#anularFactura(uow, escolaId, d.referencia_documento_id);
      }
    }
    await this.#parar(a, paragens);
    if (faltam) return this.#adiar(a, `A AGT ainda não respondeu sobre ${faltam} documento(s).`, validos);
    await uow.envios.terminar(envio.id, escolaId, { estado: 'concluido', validos });
    return 'concluido';
  }

  async #anularFactura(uow, escolaId, facturaId) {
    const factura = await uow.envios.documento(facturaId, escolaId);
    await uow.envios.estadoDoDocumento(factura.id, escolaId, EstadoDocumentoFiscal.de(factura.estado).anular().valor);
  }

  // ------------------------------------------------------------------ O pedido inteiro recusado ou cancelado

  async #recusar(a, { erros }) {
    const { envio, avisos } = a;
    avisos.push(`a AGT recusou um envio inteiro (${[...new Set(erros.map((e) => e.codigo))].join(', ')})`);
    const docs = await a.uow.envios.porDecidir(envio.id, a.escolaId);
    const apontados = new Map(docs.map((d) => [d.id, erros.filter((e) => e.numero === d.numero)]));
    const daEscola = erros.filter((e) => e.motivo && !['prazo', 'serie'].includes(e.motivo));
    const dasSeries = docs.flatMap((d) => apontados.get(d.id).filter((e) => e.motivo === 'serie').map((e) => ({ ...e, serieId: d.serie_id })));
    const foraDoPrazo = erros.find((e) => e.motivo === 'prazo');
    const paragens = [...daEscola, ...dasSeries];
    const apontou = docs.some((d) => apontados.get(d.id).length);
    // Um pedido velho faz-se de novo com a hora certa. Um acabado de fazer, ou uma recusa que não aponta para nada, é connosco
    if (!paragens.length && (foraDoPrazo ? envio.idade < RECENTE_SEGUNDOS : !apontou)) paragens.push({ ...(foraDoPrazo ?? erros[0]), motivo: 'tecnico' });
    return this.#devolver(a, { estado: 'recusado', docs, erros, paragens, apontados });
  }

  async #cancelar(a) {
    a.avisos.push('a AGT cancelou um envio, e os documentos voltam à fila');
    return this.#devolver(a, { estado: 'cancelado' });
  }

  /** Tira os documentos do envio, que termina. Voltam à fila, ou ficam parados. */
  async #devolver(a, { estado, docs, erros = null, falha = null, paragens = [], apontados = new Map() }) {
    const { uow, escolaId, envio, chaveVale } = a;
    const todos = docs ?? await uow.envios.porDecidir(envio.id, escolaId);
    if (!paragens.length && todos.some((d) => d.devolvido + 1 >= DEVOLUCOES_MAXIMO)) {
      paragens = [{ motivo: 'tecnico', codigo: '-', descricao: `Um documento já voltou para trás ${DEVOLUCOES_MAXIMO} vezes.` }];
    }
    const paraTudo = paragens.some((p) => !MotivoDeParagem.de(p.motivo).soASerie);
    const series = new Set(paragens.map((p) => p.serieId));
    for (const d of todos) {
      const seus = apontados.get(d.id) ?? [];
      await uow.envios.decidir(envio.id, d.id, escolaId, { resultado: 'devolvido', erros: resumido(seus) });
      // Com a chave trocada fica parado, para se assinar com a nova (AssinarDocumentos)
      const fica = !chaveVale || paraTudo || series.has(d.serie_id) || seus.some((e) => e.motivo !== 'prazo');
      await this.#voltarAFila(uow, escolaId, d, fica);
    }
    await uow.envios.terminar(envio.id, escolaId, { estado, erros: erros && resumido(erros), falha });
    await this.#parar(a, paragens);
    return estado;
  }

  /** A base só deixa um enviado voltar à fila passando por «parado». */
  async #voltarAFila(uow, escolaId, documento, fica) {
    let estado = EstadoDocumentoFiscal.de(documento.estado);
    if (fica || estado.valor === 'enviado') {
      estado = estado.parar();
      await uow.envios.estadoDoDocumento(documento.id, escolaId, estado.valor);
    }
    if (!fica && estado.valor === 'parado') await uow.envios.estadoDoDocumento(documento.id, escolaId, estado.retomar().valor);
  }

  /** A AGT tem os documentos, mas não aceita a pergunta. Eles ficam «enviados»; não se manda mais nada até se resolver. */
  async #perguntaRecusada(a, { erros }) {
    a.avisos.push(`a AGT não aceitou a pergunta sobre um envio (${erros.map((e) => e.codigo).join(', ')})`);
    await this.#parar(a, erros.filter((e) => e.motivo && !['prazo', 'serie'].includes(e.motivo)));
    return this.#adiar(a, `A AGT não aceitou a pergunta: ${erros[0].codigo}.`);
  }

  // ------------------------------------------------------------------ Paragens

  async #parar({ uow, escolaId, envio, chaveVale, avisos }, erros) {
    for (const e of erros) {
      const motivo = MotivoDeParagem.de(e.motivo);
      // A chave que falhou já foi trocada: os documentos seguem com a nova
      if (motivo.valor === 'chave' && !chaveVale) continue;
      const agora = await uow.envios.parar(escolaId, { nif: envio.nif, ambiente: envio.ambiente, motivo: motivo.valor, serieId: motivo.soASerie ? e.serieId : null,
        envioId: envio.id, codigo: e.codigo, descricao: e.descricao });
      if (agora) avisos.push(`os envios pararam: ${motivo.nome} (${e.codigo}). ${motivo.resolve === 'escola' ? 'Resolve-o a escola' : 'Resolve-o a equipa do PJschool'}`);
    }
  }
}
