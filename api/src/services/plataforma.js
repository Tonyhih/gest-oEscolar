import { camel, colunas, inserir, paginar } from '../util/sql.js';
import { conflito, naoEncontrado, regra } from '../middleware/erros.js';
import { gerarHash, gerarPalavraPasseProvisoria } from './autenticacao.js';
import { registar } from './auditoria.js';
import { chaveEntrada, limparFalhas } from './tentativas.js';
import { dadosEscola } from './documentos.js';
import * as pdf from '../pdf/gerador.js';
import { lerAnexoDataUrl } from '../util/anexo.js';

/** RF01, RF04: escolas com totais agregados (sem dados pessoais). */
export function listarEscolas(bd, { pagina, limite }) {
  return paginar(bd, `
    SELECT e.id, e.codigo, e.nome, e.provincia, e.municipio, e.natureza, e.ciclos, e.estado,
           EXISTS (SELECT 1 FROM escola_logotipos l WHERE l.escola_id = e.id) AS tem_logotipo,
           (SELECT count(*)::int FROM alunos a WHERE a.escola_id = e.id AND a.estado = 'activo') AS total_alunos,
           (SELECT count(*)::int FROM turmas t JOIN anos_lectivos al ON al.id = t.ano_lectivo_id
             WHERE t.escola_id = e.id AND al.activo) AS total_turmas,
           (SELECT u.nome FROM utilizadores u WHERE u.escola_id = e.id AND u.perfil = 'director' AND u.estado = 'activo'
             ORDER BY u.criado_em LIMIT 1) AS director_nome
    FROM escolas e ORDER BY e.nome`, [], { pagina, limite });
}

/** RF01 */
export async function criarEscola(bd, u, dados) {
  return bd.transaccao(async (c) => {
    const escola = await inserir(c, 'escolas', colunas(dados));
    await registar(c, u, { entidade: 'escola', entidadeId: escola.id, accao: 'criar', depois: escola });
    return camel(escola);
  });
}

/** RF03: activar ou desactivar (nunca apagar). */
export async function actualizarEscola(bd, u, id, { estado }) {
  return bd.transaccao(async (c) => {
    const { rows } = await c.query('UPDATE escolas SET estado = $2 WHERE id = $1 RETURNING *', [id, estado]);
    if (!rows[0]) throw naoEncontrado('Escola');
    await registar(c, u, { entidade: 'escola', entidadeId: id, accao: `estado_${estado}` });
    return camel(rows[0]);
  });
}

/** Província e município da escola (escolhidos da lista oficial; o esquema de validação já os uniformiza). */
export async function actualizarLocal(bd, u, id, { provincia, municipio }) {
  return bd.transaccao(async (c) => {
    const antes = (await c.query('SELECT provincia, municipio FROM escolas WHERE id = $1', [id])).rows[0];
    if (!antes) throw naoEncontrado('Escola');
    const { rows } = await c.query('UPDATE escolas SET provincia = $2, municipio = $3 WHERE id = $1 RETURNING *', [id, provincia, municipio]);
    await registar(c, u, { entidade: 'escola', entidadeId: id, accao: 'actualizar_local', antes, depois: { provincia, municipio } });
    return camel(rows[0]);
  });
}

/** RF02: conta do director. A palavra-passe provisória só é devolvida nesta resposta. */
export async function criarDirector(bd, u, escolaId, { nome, email }) {
  return bd.transaccao(async (c) => {
    const { rows } = await c.query('SELECT id FROM escolas WHERE id = $1', [escolaId]);
    if (!rows[0]) throw naoEncontrado('Escola');
    const existente = await c.query(
      `SELECT 1 FROM utilizadores WHERE escola_id = $1 AND perfil = 'director' AND estado = 'activo'`, [escolaId]);
    if (existente.rows[0]) throw conflito('A escola já tem um director activo.');

    const palavraPasseProvisoria = gerarPalavraPasseProvisoria();
    const director = await inserir(c, 'utilizadores', {
      escola_id: escolaId, nome, email, perfil: 'director',
      palavra_passe_hash: await gerarHash(palavraPasseProvisoria), trocar_palavra_passe: true,
    });
    await registar(c, u, { entidade: 'utilizador', entidadeId: director.id, accao: 'criar_director' });
    return { utilizador: publico(director), palavraPasseProvisoria };
  });
}

/** Funções da equipa que podem passar a director (e que o director anterior pode ficar a ter). */
export const PERFIS_EQUIPA = ['subdirector_pedagogico', 'subdirector_administrativo', 'secretaria', 'coordenador', 'professor'];

/**
 * Para mudar de director: o director actual da escola e as pessoas activas da equipa que o podem substituir.
 * Só nome, função e nome de utilizador (PJ…): o administrador não precisa de mais dados pessoais.
 */
export async function equipaEscola(bd, escolaId) {
  const { rows: [escola] } = await bd.query('SELECT id, nome FROM escolas WHERE id = $1', [escolaId]);
  if (!escola) throw naoEncontrado('Escola');
  const { rows } = await bd.query(`
    SELECT id, nome, perfil, nome_utilizador FROM utilizadores
    WHERE escola_id = $1 AND estado = 'activo' AND perfil = ANY($2)
    ORDER BY perfil = 'director' DESC, array_position($2::text[], perfil), nome`, [escolaId, ['director', ...PERFIS_EQUIPA]]);
  const pessoa = (r) => ({ id: r.id, nome: r.nome, perfil: r.perfil, nomeUtilizador: r.nome_utilizador ?? null });
  return {
    escola: { id: escola.id, nome: escola.nome },
    directores: rows.filter((r) => r.perfil === 'director').map(pessoa),
    equipa: rows.filter((r) => r.perfil !== 'director').map(pessoa),
  };
}

/**
 * Mudar de director: o administrador escolhe uma pessoa activa da equipa da escola ou cria uma conta nova.
 * - O novo director recebe uma palavra-passe provisória (mostrada uma só vez) e tem de a trocar no primeiro
 *   acesso; deixa de ter palavra-passe gerida, porque a gerada era conhecida do director anterior.
 *   As sessões que tinha abertas terminam (a versão da sessão muda com o hash).
 * - O director anterior perde o acesso de director: por omissão a conta fica desactivada; também pode ficar
 *   na escola com outra função. Em ambos os casos a conta e o histórico (notas, auditoria) ficam e as
 *   sessões abertas terminam.
 * - A troca fica na auditoria da escola, para o novo director a ver.
 */
export async function mudarDirector(bd, u, escolaId, { novo, anterior }) {
  return bd.transaccao(async (c) => {
    // FOR UPDATE: duas trocas ao mesmo tempo na mesma escola esperam uma pela outra
    const { rows: [escola] } = await c.query('SELECT id FROM escolas WHERE id = $1 FOR UPDATE', [escolaId]);
    if (!escola) throw naoEncontrado('Escola');
    const { rows: antigos } = await c.query(
      `SELECT * FROM utilizadores WHERE escola_id = $1 AND perfil = 'director' AND estado = 'activo' ORDER BY criado_em`, [escolaId]);

    const palavraPasseProvisoria = gerarPalavraPasseProvisoria();
    const hash = await gerarHash(palavraPasseProvisoria);
    let director;
    let funcaoAnterior = null;
    if (novo.utilizadorId) {
      if (antigos.some((a) => a.id === novo.utilizadorId)) throw regra('Essa pessoa já é a directora ou o director da escola.');
      const { rows: [pessoa] } = await c.query(
        `SELECT * FROM utilizadores WHERE id = $1 AND escola_id = $2 AND estado = 'activo' AND perfil = ANY($3)`,
        [novo.utilizadorId, escolaId, PERFIS_EQUIPA]);
      if (!pessoa) throw regra('Escolha uma pessoa activa da equipa desta escola.');
      funcaoAnterior = pessoa.perfil;
      ({ rows: [director] } = await c.query(
        `UPDATE utilizadores SET perfil = 'director', palavra_passe_hash = $2, trocar_palavra_passe = true, senha_gerida = false
         WHERE id = $1 RETURNING *`, [pessoa.id, hash]));
    } else {
      director = await inserir(c, 'utilizadores', {
        escola_id: escolaId, nome: novo.nome, email: novo.email, perfil: 'director',
        palavra_passe_hash: hash, trocar_palavra_passe: true,
      });
    }

    for (const a of antigos) {
      if (anterior === 'desactivar') {
        await c.query(`UPDATE utilizadores SET estado = 'inactivo', sessao_versao = sessao_versao + 1 WHERE id = $1`, [a.id]);
      } else {
        await c.query(`UPDATE utilizadores SET perfil = $2, sessao_versao = sessao_versao + 1 WHERE id = $1`, [a.id, anterior]);
        if (anterior === 'professor') {
          await c.query(`INSERT INTO professores (escola_id, utilizador_id) SELECT $1, $2
                         WHERE NOT EXISTS (SELECT 1 FROM professores WHERE utilizador_id = $2)`, [escolaId, a.id]);
        }
      }
    }

    const anteriores = antigos.map((a) => ({ id: a.id, nome: a.nome, ficou: anterior }));
    // Na auditoria da escola (não na da plataforma), para a direcção da escola ver quem mudou o director
    await registar(c, { id: u.id, escolaId }, {
      entidade: 'utilizador', entidadeId: director.id, accao: 'mudar_director',
      antes: { directores: anteriores.map(({ id, nome }) => ({ id, nome })) },
      depois: { director: { id: director.id, nome: director.nome, funcaoAnterior }, anteriorFica: anterior },
    });
    return { utilizador: publico(director), palavraPasseProvisoria, anteriores };
  });
}

/** Tamanho máximo do pedido assinado (PDF ou fotografia, já reduzida no navegador). */
export const MAX_PEDIDO = 800000;

export function lerPedidoAssinado(ficheiro) {
  return lerAnexoDataUrl(ficheiro, MAX_PEDIDO, {
    tipo: 'O pedido assinado tem de ser um PDF ou uma fotografia (JPEG, PNG ou WebP).',
    grande: 'O pedido assinado é grande demais (até 800 KB): digitalize-o com menos qualidade e tente de novo.',
    invalido: 'O ficheiro do pedido assinado não é válido.',
  });
}

/** O director activo da escola a quem se redefine a palavra-passe (sem utilizadorId, tem de haver um só). */
async function directorAlvo(c, escolaId, utilizadorId) {
  const { rows: [escola] } = await c.query('SELECT id FROM escolas WHERE id = $1', [escolaId]);
  if (!escola) throw naoEncontrado('Escola');
  const { rows: directores } = await c.query(
    `SELECT id, nome, email, nome_utilizador FROM utilizadores
     WHERE escola_id = $1 AND perfil = 'director' AND estado = 'activo' ORDER BY criado_em`, [escolaId]);
  if (!directores.length) throw regra('Esta escola não tem director activo. Use «Director» para criar a conta.');
  if (utilizadorId) {
    const alvo = directores.find((d) => d.id === utilizadorId);
    if (!alvo) throw regra('Essa pessoa não é a directora ou o director activo desta escola.');
    return alvo;
  }
  if (directores.length > 1) throw regra('A escola tem mais de um director activo: escolha qual.');
  return directores[0];
}

/**
 * Nota de pedido de redefinição da palavra-passe, já com o nome do director e da escola, para o director
 * assinar, carimbar e entregar. Depois de assinada, é anexada na redefinição.
 */
export async function notaPedidoPalavraPasse(bd, escolaId, { utilizadorId } = {}) {
  const director = await directorAlvo(bd, escolaId, utilizadorId);
  const escola = await dadosEscola(bd, escolaId);
  return pdf.pedidoPalavraPasseDirector({
    escola, hoje: new Date().toISOString().slice(0, 10),
    director: { nome: director.nome, email: director.email, nomeUtilizador: director.nome_utilizador },
  });
}

/**
 * Redefinir a palavra-passe do director, quando ele a pede (de preferência por escrito, com a nota de pedido assinada e carimbada).
 * - O pedido assinado (PDF ou fotografia) é opcional, a não ser que o administrador o torne obrigatório
 *   (definição da plataforma); quando é anexado, fica guardado com a redefinição.
 * - Gera uma palavra-passe provisória nova (mostrada uma só vez); o director tem de a trocar no primeiro
 *   acesso. A antiga deixa de servir e as sessões abertas terminam (a versão da sessão muda com o hash).
 * - Desbloqueia a entrada do director, se tiver ficado bloqueada por tentativas falhadas.
 * - Fica na auditoria da escola, para o director ver quem a redefiniu.
 * Sem utilizadorId, é o director activo da escola (tem de haver um só).
 */
export async function redefinirPalavraPasseDirector(bd, u, escolaId, { utilizadorId, pedido } = {}) {
  const anexo = pedido ? lerPedidoAssinado(pedido.ficheiro) : null;
  return bd.transaccao(async (c) => {
    // Em «Cobrança e palavras-passe», o administrador pode tornar o pedido assinado obrigatório
    if (!anexo && (await c.query('SELECT pedido_assinado_obrigatorio AS o FROM plataforma_definicoes')).rows[0]?.o) {
      throw regra('Anexe o pedido assinado e carimbado pelo director: está definido como obrigatório em «Cobrança e palavras-passe».');
    }
    const alvo = await directorAlvo(c, escolaId, utilizadorId);
    const guardado = anexo && (await c.query(
      `INSERT INTO pedidos_palavra_passe_director (escola_id, director_id, tipo, ficheiro, nome_ficheiro, anexado_por)
       VALUES ($1, $2, $3, decode($4, 'base64'), $5, $6) RETURNING id, anexado_em`,
      [escolaId, alvo.id, anexo.tipo, anexo.bytes.toString('base64'), pedido.nome ?? null, u.id])).rows[0];

    const palavraPasseProvisoria = gerarPalavraPasseProvisoria();
    const { rows: [director] } = await c.query(
      `UPDATE utilizadores SET palavra_passe_hash = $2, trocar_palavra_passe = true, senha_gerida = false
       WHERE id = $1 RETURNING *`, [alvo.id, await gerarHash(palavraPasseProvisoria)]);
    const chaves = [alvo.email && chaveEntrada('email', alvo.email), alvo.nome_utilizador && chaveEntrada('utilizador', alvo.nome_utilizador)]
      .filter(Boolean);
    if (chaves.length) await limparFalhas(c, chaves);

    // Na auditoria da escola (não na da plataforma), para a direcção da escola ver quem a redefiniu
    await registar(c, { id: u.id, escolaId }, {
      entidade: 'utilizador', entidadeId: director.id, accao: 'redefinir_palavra_passe_director',
      depois: { director: { id: director.id, nome: director.nome }, pedidoAssinado: guardado?.id ?? null },
    });
    return { utilizador: publico(director), palavraPasseProvisoria, pedido: guardado ? { id: guardado.id, anexadoEm: guardado.anexado_em } : null };
  });
}

/** Pedidos assinados já anexados nesta escola (o mais recente primeiro), sem o ficheiro. */
export async function listarPedidosPalavraPasse(bd, escolaId) {
  if (!(await bd.query('SELECT 1 FROM escolas WHERE id = $1', [escolaId])).rows[0]) throw naoEncontrado('Escola');
  const { rows } = await bd.query(`
    SELECT p.id, p.tipo, p.nome_ficheiro, octet_length(p.ficheiro)::int AS tamanho, p.anexado_em,
           d.nome AS director, a.nome AS anexado_por
    FROM pedidos_palavra_passe_director p
    JOIN utilizadores d ON d.id = p.director_id
    LEFT JOIN utilizadores a ON a.id = p.anexado_por
    WHERE p.escola_id = $1 ORDER BY p.anexado_em DESC`, [escolaId]);
  return rows.map(camel);
}

const EXTENSOES = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** O ficheiro de um pedido assinado: { tipo, nome, bytes }. */
export async function obterPedidoPalavraPasse(bd, escolaId, pedidoId) {
  const { rows: [p] } = await bd.query(
    `SELECT tipo, encode(ficheiro, 'base64') AS b64, anexado_em FROM pedidos_palavra_passe_director WHERE id = $1 AND escola_id = $2`, [pedidoId, escolaId]);
  if (!p) throw naoEncontrado('Pedido');
  const dia = new Date(p.anexado_em).toISOString().slice(0, 10);
  return { tipo: p.tipo, nome: `pedido-palavra-passe-director-${dia}.${EXTENSOES[p.tipo]}`, bytes: Buffer.from(p.b64.replace(/\s/g, ''), 'base64') };
}

/** Utilizador sem o hash da palavra-passe. */
export const publico = ({ id, nome, email, perfil, estado, nome_utilizador }) => ({
  id, nome, email, perfil, estado, nomeUtilizador: nome_utilizador ?? null,
});
