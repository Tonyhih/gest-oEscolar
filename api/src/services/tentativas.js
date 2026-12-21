// Fase 3: o bloqueio por conta passou para src/aplicacao/tentativas (com as regras em
// src/dominio/autenticacao/BloqueioEntrada.js e o SQL em src/repositorios/RepositorioTentativas.js).
// Já ninguém importa este ficheiro; fica só a reencaminhar até ser apagado.
export {
  MAX_FALHAS, JANELA_MINUTOS, chaveEntrada, ERRO_BLOQUEADO, exigirNaoBloqueado, registarFalha, limparFalhas, comBloqueio,
} from '../aplicacao/tentativas/index.js';
