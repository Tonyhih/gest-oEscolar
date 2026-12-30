// Recursos dos comunicados livres: a gestão da direcção e o feed do portal. As vistas não conhecem os URLs
// da API; cada função recebe os identificadores do caminho e passa o resto (corpo, opções) a api/cliente.js.
import { api } from '@/api/cliente.js';

export const comunicados = {
  /** Todos os comunicados da escola (gestão). */
  listar: (...resto) => api.get('/comunicados', ...resto),
  /** Escreve um comunicado novo (rascunho). */
  criar: (...resto) => api.post('/comunicados', ...resto),
  /** Um comunicado, com os destinos e os números de leitura. */
  obter: (comunicadoId, ...resto) => api.get(`/comunicados/${comunicadoId}`, ...resto),
  /** Altera um comunicado. */
  editar: (comunicadoId, ...resto) => api.patch(`/comunicados/${comunicadoId}`, ...resto),
  /** Publica um comunicado (passa a aparecer no portal). */
  publicar: (comunicadoId, ...resto) => api.post(`/comunicados/${comunicadoId}/publicar`, ...resto),
  /** Arquiva um comunicado. */
  arquivar: (comunicadoId, ...resto) => api.post(`/comunicados/${comunicadoId}/arquivar`, ...resto),
  /** O recibo de leitura: quem já leu (e confirmou). */
  leituras: (comunicadoId, ...resto) => api.get(`/comunicados/${comunicadoId}/leituras`, ...resto),
  /** Os comunicados dirigidos à conta do portal. */
  doPortal: (...resto) => api.get('/portal/comunicados', ...resto),
  /** Marca comunicados do portal como lidos (ou todos). */
  marcarLidos: (...resto) => api.post('/portal/comunicados/lidos', ...resto),
};

/** Os pedidos deste módulo (método e caminho, com «:» nos parâmetros), para o teste dos recursos (F5.4). */
export const CAMINHOS = Object.freeze([
  ['get', '/comunicados'],
  ['post', '/comunicados'],
  ['get', '/comunicados/:'],
  ['patch', '/comunicados/:'],
  ['post', '/comunicados/:/publicar'],
  ['post', '/comunicados/:/arquivar'],
  ['get', '/comunicados/:/leituras'],
  ['get', '/portal/comunicados'],
  ['post', '/portal/comunicados/lidos'],
]);
