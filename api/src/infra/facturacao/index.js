// A ligação à PJ Facturação, o outro programa que emite as facturas. Configura-se uma vez, ao criar a aplicação, com as
// variáveis PJF_*. Sem elas não se fala com ninguém: as páginas dizem-no e nada mais muda.
import { ClientePJFacturacao } from './ClientePJFacturacao.js';

export { ClientePJFacturacao };
export { FalhaDaFacturacao } from './FalhaDaFacturacao.js';

let cliente = null;

/** @param {{ endereco: string, programa: string, privada: string, avisosPublica: string } | null | undefined} config */
export function configurarFacturacao(config) { cliente = config ? new ClientePJFacturacao(config) : null; }

/** @returns {ClientePJFacturacao | null} null se o servidor não a tem configurada */
export const pjFacturacao = () => cliente;
