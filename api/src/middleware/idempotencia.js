import { ErroAplicacao } from './erros.js';

const CHAVE = /^[A-Za-z0-9-]{16,64}$/;
const ALTERA = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const VALIDADE = "interval '30 days'";

/**
 * Envios repetidos (cabeçalho Idempotency-Key): o telemóvel sem rede guarda os registos e envia-os
 * mais tarde, e pode enviá-los mais do que uma vez se a ligação cair a meio. A primeira vez é tratada
 * normalmente e a resposta fica guardada; as seguintes recebem a mesma resposta sem repetir o registo.
 * Só respostas 2xx ficam guardadas: um erro (turma cheia, por exemplo) pode ser corrigido e reenviado.
 */
export async function idempotencia(req, res) {
  const chave = req.get('idempotency-key');
  if (!chave || !ALTERA.has(req.method) || !req.utilizador) return false;
  if (!CHAVE.test(chave)) throw new ErroAplicacao('Chave de envio inválida.', 400, 'VALIDACAO');
  const u = req.utilizador.id;
  const caminho = req.originalUrl.split('?')[0].slice(0, 300);

  await req.bd.query(`DELETE FROM pedidos_idempotentes WHERE criado_em < now() - ${VALIDADE}`);
  const novo = await req.bd.query(
    `INSERT INTO pedidos_idempotentes (utilizador_id, chave, metodo, caminho) VALUES ($1, $2, $3, $4)
     ON CONFLICT DO NOTHING RETURNING chave`, [u, chave, req.method, caminho]);
  if (!novo.rows.length) {
    const { rows: [r] } = await req.bd.query(
      'SELECT metodo, caminho, estado, corpo FROM pedidos_idempotentes WHERE utilizador_id = $1 AND chave = $2', [u, chave]);
    if (r.metodo !== req.method || r.caminho !== caminho) {
      throw new ErroAplicacao('Esta chave de envio já foi usada noutro pedido.', 422, 'VALIDACAO');
    }
    if (r.estado === null) throw new ErroAplicacao('Este registo ainda está a ser gravado. Tente daqui a pouco.', 409, 'EM_CURSO');
    res.set('Idempotent-Replayed', 'true');
    if (r.corpo === null) res.status(r.estado).end();
    else res.status(r.estado).json(r.corpo);
    return true;
  }

  // Guarda a resposta antes de a enviar (um reenvio logo a seguir já a encontra); um erro liberta a chave
  const guardar = (estado, corpo) => (estado >= 200 && estado < 300
    ? req.bd.query('UPDATE pedidos_idempotentes SET estado = $3, corpo = $4 WHERE utilizador_id = $1 AND chave = $2',
      [u, chave, estado, corpo === undefined ? null : JSON.stringify(corpo)])
    : req.bd.query('DELETE FROM pedidos_idempotentes WHERE utilizador_id = $1 AND chave = $2', [u, chave])).catch(() => {});
  let tratado = false;
  const json = res.json.bind(res);
  res.json = (corpo) => {
    tratado = true;
    guardar(res.statusCode, corpo).finally(() => json(corpo));
    return res;
  };
  // Respostas sem JSON (204, PDF): guarda só o estado
  res.on('finish', () => { if (!tratado) guardar(res.statusCode); });
  return false;
}
