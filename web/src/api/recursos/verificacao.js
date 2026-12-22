// Recursos da verificação pública dos documentos (decisão 7): sem sessão; a página só pede o documento pelo código.
import { api } from '@/api/cliente.js';

export const verificacao = {
  /** O documento com esse código (certificado ou declaração emitidos pelo PJschool). */
  documento: (codigo, ...resto) => api.get(`/verificar/${codigo}`, ...resto),
};

/** Os pedidos deste módulo (método e caminho, com «:» nos parâmetros), para o teste das vistas. */
export const CAMINHOS = Object.freeze([['get', '/verificar/:']]);
