// Eventos de segurança (etapa 08 da revisão): entradas falhadas, identificadores bloqueados,
// sessões inválidas, acessos recusados e limites por IP. Cada evento é UMA linha JSON no registo
// do servidor (no Render: Logs, procurar «seguranca»), para se ver um ataque enquanto acontece.
//
// Nunca leva palavras-passe, tokens, códigos, emails, telemóveis nem nomes: só o tipo, a rota
// (o padrão, sem ids nem query), o método, o IP, o id do utilizador quando já se sabe quem é e,
// nas entradas, o início do resumo SHA-256 do identificador (o mesmo do contador de bloqueio),
// que permite ver que é sempre a mesma conta sem dizer qual.

let destino = (linha) => { if (process.env.NODE_ENV !== 'test') console.warn(linha); };

/** Para os testes: recebe as linhas em vez da consola. Devolve a função para repor a anterior. */
export function definirDestinoEventos(fn) {
  const anterior = destino;
  destino = fn;
  return () => { destino = anterior; };
}

// O caminho sem a query e com os ids trocados por :id (no tratamento de erros já não há req.route)
const ID = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\d+)$/i;
const rotaDe = (req) => (req.originalUrl ?? req.url ?? '').split('?')[0].slice(0, 200)
  .split('/').map((parte) => (ID.test(parte) ? ':id' : parte)).join('/');

export function registarEvento(req, tipo, extra = {}) {
  const evento = {
    seguranca: tipo,
    em: new Date().toISOString(),
    metodo: req.method,
    rota: rotaDe(req),
    ip: req.ip,
    ...(req.utilizador ? { utilizador: req.utilizador.id } : {}),
    ...extra,
  };
  try { destino(JSON.stringify(evento)); } catch { /* o registo nunca pode derrubar o pedido */ }
}

/** Decide, a partir do erro devolvido ao cliente, se é um evento de segurança e qual. */
export function eventoDoErro(req, erro) {
  const { estado, codigo } = erro;
  const entrada = erro.chaveEntrada ? { identificador: erro.chaveEntrada } : {};
  if (erro.chaveEntrada && (estado === 400 || estado === 401)) {
    return registarEvento(req, erro.bloqueou ? 'identificador_bloqueado' : 'entrada_falhada', entrada);
  }
  if (codigo === 'BLOQUEADO') return registarEvento(req, 'entrada_recusada_bloqueado', entrada);
  if (codigo === 'LIMITE_DOCUMENTOS') return registarEvento(req, 'limite_documentos');
  if (estado === 401) return registarEvento(req, 'sessao_invalida');
  if (estado === 403 && codigo !== 'TROCAR_PALAVRA_PASSE') return registarEvento(req, 'acesso_recusado');
  return undefined;
}
