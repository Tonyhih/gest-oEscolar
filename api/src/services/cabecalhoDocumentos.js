// Fase 3: o cabeçalho dos documentos passou para src/aplicacao/cabecalho (forma em src/dominio/documentos/Cabecalho.js,
// SQL em src/repositorios/RepositorioCabecalho.js). Já ninguém importa este ficheiro; fica só a reencaminhar até ser apagado.
export { dadosEscola, contexto, hoje } from '../aplicacao/cabecalho/index.js';
