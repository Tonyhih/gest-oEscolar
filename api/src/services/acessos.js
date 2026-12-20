// Acesso dos encarregados de educação ao portal, sem email nem palavra-passe provisória:
//  1. a escola gera um código de activação (na matrícula, na ficha do aluno, para a turma toda ou ao aprovar um pedido);
//  2. o encarregado abre a ligação (QR ou WhatsApp), escreve o telemóvel e o código e escolhe a palavra-passe;
//  3. recebe um código de recuperação para repor a palavra-passe sozinho, quando a esquecer.
// Na mesma escola, o mesmo número de telemóvel é a mesma pessoa: uma conta vê todos os educandos.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { ErroAplicacao, conflito, naoEncontrado, proibido, regra } from '../middleware/erros.js';
import { camel } from '../util/sql.js';
import { normalizarTelefone } from '../util/telefone.js';
import { registar } from './auditoria.js';
import { SQL_DESIGNACAO_TURMA, SQL_ESTADO_ACESSO, encarregadoPorTelefone } from './pessoas.js';
import { exigirEncarregadoDaTurmaDirigida } from './direccaoTurma.js';
import { carregarUtilizador, gastarTempo, gerarHash, gerarSenha, iniciarSessao } from './autenticacao.js';
import { chaveEntrada, comBloqueio } from './tentativas.js';

const VALIDADE_DIAS = 30;
// Revisão de segurança, etapa 17: para quem já tem conta, o código repõe a palavra-passe. Vale pouco tempo
// e anula os anteriores por usar: um papel perdido não abre a conta durante um mês.
const VALIDADE_REPOSICAO_HORAS = 72;

/** Validade do código: 30 dias na primeira activação, 72 horas quando a conta já existe. */
const validade = (temConta) => (temConta ? `${VALIDADE_REPOSICAO_HORAS} hours` : `${VALIDADE_DIAS} days`);
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sem I, O, 0 e 1 (confundem-se)

/** Código legível em grupos de 4: «K7PQ-4XZM». */
function gerarCodigo(grupos) {
  const letras = [...randomBytes(grupos * 4)].map((b) => ALFABETO[b % ALFABETO.length]);
  return Array.from({ length: grupos }, (_, i) => letras.slice(i * 4, i * 4 + 4).join('')).join('-');
}
const limpar = (codigo) => String(codigo).toUpperCase().replace(/[^A-Z0-9]/g, '');
/** Só o HMAC do código fica na base de dados (a chave deriva do segredo da API). */
const hmac = (chave, codigo) => createHmac('sha256', chave).update(limpar(codigo)).digest('hex');

const ERRO_ACTIVAR = () => new ErroAplicacao(
  'O número de telemóvel ou o código não estão certos, ou o código já foi usado ou caducou.', 400, 'CODIGO_INVALIDO');
const ERRO_RECUPERAR = () => new ErroAplicacao(
  'O número de telemóvel ou o código de recuperação não estão certos.', 400, 'CODIGO_INVALIDO');

// ----------------------------------------------------------------------------- Encarregados repetidos

/** Para a ficha: «Este número já é de Joana Lukeny (mãe da Graça Lukeny)». */
export async function procurarPorTelefone(bd, u, { telefone }) {
  const e = await encarregadoPorTelefone(bd, u.escolaId, telefone);
  if (!e) return { encarregado: null };
  const alunos = (await bd.query(`
    SELECT a.id, a.nome, ae.parentesco FROM aluno_encarregados ae JOIN alunos a ON a.id = ae.aluno_id
    JOIN encarregados e ON e.id = ae.encarregado_id
    WHERE e.escola_id = $1 AND e.telefone_normalizado = $2 ORDER BY a.nome`, [u.escolaId, e.telefone_normalizado])).rows;
  return { encarregado: { id: e.id, nome: e.nome, telefone: e.telefone, acessoPortal: e.utilizador_id !== null, alunos } };
}

// ----------------------------------------------------------------------------- Códigos de activação

/**
 * Gera um código de activação para o encarregado (dentro de uma transacção). Na primeira activação, os
 * códigos anteriores continuam válidos até caducarem: o papel e o WhatsApp podem ter códigos diferentes.
 * Para quem já tem conta, o código serve para escolher uma palavra-passe nova: vale 72 horas e anula
 * os códigos anteriores por usar (de todas as fichas ligadas à mesma conta).
 */
async function novoCodigo(c, u, chave, encarregado) {
  const temConta = Boolean(encarregado.utilizador_id);
  if (temConta) {
    await c.query(`UPDATE codigos_acesso SET usado_em = now() WHERE usado_em IS NULL
      AND encarregado_id IN (SELECT id FROM encarregados WHERE utilizador_id = $1)`, [encarregado.utilizador_id]);
  }
  const codigo = gerarCodigo(2);
  const r = (await c.query(`
    INSERT INTO codigos_acesso (escola_id, encarregado_id, codigo_hash, criado_por, expira_em)
    VALUES ($1, $2, $3, $4, now() + $5::interval) RETURNING expira_em`,
  [u.escolaId, encarregado.id, hmac(chave, codigo), u.id, validade(temConta)])).rows[0];
  await registar(c, u, { entidade: 'encarregado', entidadeId: encarregado.id, accao: 'codigo_acesso_portal' });
  return { codigo, expiraEm: r.expira_em };
}

const CONTA_JA_ACTIVA = 'já tem a conta do portal activa. Se esqueceu a palavra-passe, pode usar o código de recuperação '
  + 'ou pedir um código novo à secretaria.';

/**
 * O director de turma só dá o código para a primeira activação. Um código para uma conta que já existe
 * repõe a palavra-passe dessa conta: isso só a secretaria e a direcção fazem.
 */
async function exigirPrimeiraActivacao(c, u, utilizadorId, quem = 'Este encarregado') {
  if (u.perfil !== 'professor' || !utilizadorId) return;
  const conta = (await c.query('SELECT estado FROM utilizadores WHERE id = $1', [utilizadorId])).rows[0];
  if (conta?.estado === 'activo') throw regra(`${quem} ${CONTA_JA_ACTIVA}`);
}

/** O que a folha de acesso e a mensagem de WhatsApp precisam de mostrar. */
async function folha(c, u, encarregado, { codigo, expiraEm }) {
  const alunos = (await c.query(`
    SELECT a.nome, ${SQL_DESIGNACAO_TURMA} AS turma
    FROM aluno_encarregados ae JOIN encarregados e ON e.id = ae.encarregado_id JOIN alunos a ON a.id = ae.aluno_id
    LEFT JOIN matriculas m ON m.aluno_id = a.id AND m.estado = 'activa'
      AND m.ano_lectivo_id = (SELECT id FROM anos_lectivos WHERE escola_id = a.escola_id AND activo)
    LEFT JOIN turmas t ON t.id = m.turma_id LEFT JOIN classes cl ON cl.id = t.classe_id
    LEFT JOIN classes_catalogo cc ON cc.codigo = cl.codigo
    WHERE e.escola_id = $1 AND a.estado = 'activo'
      AND (e.telefone_normalizado = $2 OR ($2::text IS NULL AND e.id = $3)) ORDER BY a.nome`,
  [u.escolaId, encarregado.telefone_normalizado ?? null, encarregado.id])).rows;
  const escola = (await c.query('SELECT nome FROM escolas WHERE id = $1', [u.escolaId])).rows[0];
  return {
    codigo, expiraEm,
    encarregado: {
      id: encarregado.id, nome: encarregado.nome, telefone: encarregado.telefone,
      telefoneNormalizado: encarregado.telefone_normalizado, contaActiva: encarregado.utilizador_id !== null,
    },
    alunos, escola: { nome: escola.nome },
  };
}

/** Ficha do aluno: «Dar acesso ao portal» (ou «Novo código», se o encarregado perdeu o acesso). */
export async function codigoEncarregado(bd, u, chave, encarregadoId) {
  await exigirEncarregadoDaTurmaDirigida(bd, u, encarregadoId); // o director de turma: só os da sua turma
  return bd.transaccao(async (c) => {
    const e = (await c.query('SELECT * FROM encarregados WHERE id = $1 AND escola_id = $2', [encarregadoId, u.escolaId])).rows[0];
    if (!e) throw naoEncontrado('Encarregado');
    if (!e.telefone_normalizado) throw regra(SEM_TELEFONE);
    await exigirPrimeiraActivacao(c, u, e.utilizador_id);
    return folha(c, u, e, await novoCodigo(c, u, chave, e));
  });
}

/** Na matrícula: o código nasce com a ficha (usado por matriculas.matricularNovo). */
export async function codigoNaMatricula(c, u, chave, encarregadoId) {
  const e = (await c.query('SELECT * FROM encarregados WHERE id = $1', [encarregadoId])).rows[0];
  if (e.utilizador_id) return folha(c, u, e, { codigo: null, expiraEm: null });
  if (!e.telefone_normalizado) return criarUtilizadorEncarregado(c, u, e);
  return folha(c, u, e, await novoCodigo(c, u, chave, e));
}

// ----------------------------------------------------------------------------- Encarregado sem telemóvel

const SEM_TELEFONE = 'Este encarregado não tem telemóvel na ficha. Use «Criar utilizador»: o sistema gera o utilizador '
  + '(n.º de processo do educando e dois algarismos) e uma palavra-passe para entregar em papel.';

/** «LDA 101/0008» → «LDA-101-0008»: só letras maiúsculas, algarismos e hífenes. */
const baseUtilizador = (numeroProcesso) => String(numeroProcesso).toUpperCase()
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 44);

/**
 * Nome de utilizador do encarregado sem telemóvel: o n.º de processo do educando, um hífen e dois algarismos,
 * a começar em 01 (o segundo encarregado do mesmo aluno fica com 02). Único em toda a plataforma.
 */
async function nomeUtilizadorEncarregado(c, numeroProcesso) {
  const base = baseUtilizador(numeroProcesso) || 'EE';
  for (let n = 1; n <= 99; n += 1) {
    const nome = `${base}-${String(n).padStart(2, '0')}`;
    if (!(await c.query('SELECT 1 FROM utilizadores WHERE nome_utilizador = $1', [nome])).rows.length) return nome;
  }
  throw regra('Não foi possível gerar o nome de utilizador deste encarregado.');
}

/** O educando que dá o nome ao utilizador: o aluno indicado, se for deste encarregado, ou o primeiro dele. */
async function educandoDoUtilizador(c, e, alunoId) {
  const alunos = (await c.query(`
    SELECT a.id, a.numero_processo FROM aluno_encarregados ae JOIN alunos a ON a.id = ae.aluno_id
    WHERE ae.encarregado_id = $1 ORDER BY ae.principal DESC, a.criado_em`, [e.id])).rows;
  const a = alunos.find((x) => x.id === alunoId) ?? alunos[0];
  if (!a) throw regra('Ligue primeiro este encarregado a um aluno.');
  return a;
}

/** Folha do utilizador gerado: o que a secretaria entrega em papel (a palavra-passe só aparece agora). */
async function folhaUtilizador(c, u, e, { utilizador, palavraPasse, nova }) {
  const base = await folha(c, u, { ...e, telefone_normalizado: null, utilizador_id: true }, { codigo: null, expiraEm: null });
  return { ...base, tipo: 'utilizador', utilizador, palavraPasse, nova };
}

/** Cria a conta do encarregado sem telemóvel (dentro de uma transacção). */
async function criarUtilizadorEncarregado(c, u, e, alunoId) {
  const aluno = await educandoDoUtilizador(c, e, alunoId);
  const utilizador = await nomeUtilizadorEncarregado(c, aluno.numero_processo);
  const palavraPasse = gerarSenha();
  const id = (await c.query(`
    INSERT INTO utilizadores (escola_id, nome, perfil, nome_utilizador, palavra_passe_hash, trocar_palavra_passe)
    VALUES ($1, $2, 'encarregado', $3, $4, true) RETURNING id`,
  [u.escolaId, e.nome, utilizador, await gerarHash(palavraPasse)])).rows[0].id;
  await c.query('UPDATE encarregados SET utilizador_id = $2 WHERE id = $1', [e.id, id]);
  await c.query('UPDATE codigos_acesso SET usado_em = now() WHERE encarregado_id = $1 AND usado_em IS NULL', [e.id]);
  await registar(c, u, { entidade: 'encarregado', entidadeId: e.id, accao: 'utilizador_portal', depois: { utilizador } });
  return folhaUtilizador(c, u, e, { utilizador, palavraPasse, nova: false });
}

/**
 * Ficha do aluno: «Criar utilizador» para o encarregado sem telemóvel. Se já tem o utilizador gerado,
 * gera outra palavra-passe (as sessões abertas terminam). O director de turma só cria o primeiro acesso.
 */
export async function utilizadorEncarregado(bd, u, encarregadoId, { aluno } = {}) {
  await exigirEncarregadoDaTurmaDirigida(bd, u, encarregadoId);
  return bd.transaccao(async (c) => {
    const e = (await c.query('SELECT * FROM encarregados WHERE id = $1 AND escola_id = $2 FOR UPDATE', [encarregadoId, u.escolaId])).rows[0];
    if (!e) throw naoEncontrado('Encarregado');
    if (!e.utilizador_id) return criarUtilizadorEncarregado(c, u, e, aluno);
    const conta = (await c.query('SELECT id, nome_utilizador, telefone FROM utilizadores WHERE id = $1', [e.utilizador_id])).rows[0];
    if (!conta?.nome_utilizador) {
      throw regra('Este encarregado já tem conta no portal com o telemóvel. Para repor a palavra-passe, use «Novo código».');
    }
    await exigirPrimeiraActivacao(c, u, conta.id);
    const palavraPasse = gerarSenha();
    await c.query(`UPDATE utilizadores SET palavra_passe_hash = $2, trocar_palavra_passe = true, sessao_versao = sessao_versao + 1
      WHERE id = $1`, [conta.id, await gerarHash(palavraPasse)]);
    await registar(c, u, { entidade: 'encarregado', entidadeId: e.id, accao: 'repor_palavra_passe', depois: { utilizador: conta.nome_utilizador } });
    return folhaUtilizador(c, u, e, { utilizador: conta.nome_utilizador, palavraPasse, nova: true });
  });
}

/** Só a secretaria, a direcção e o director da turma tratam dos acessos dos encarregados de uma turma. */
async function turmaDosAcessos(bd, u, turmaId) {
  const t = (await bd.query(`SELECT t.id, ${SQL_DESIGNACAO_TURMA} AS designacao FROM turmas t
    JOIN classes c ON c.id = t.classe_id JOIN classes_catalogo cc ON cc.codigo = c.codigo
    WHERE t.id = $1 AND t.escola_id = $2`, [turmaId, u.escolaId])).rows[0];
  if (!t) throw naoEncontrado('Turma');
  if (u.perfil === 'professor' && !u.turmasDirigidas.includes(t.id)) {
    throw proibido('Só o director de turma trata dos acessos dos encarregados desta turma.');
  }
  return t;
}

/** Encarregado principal de cada aluno com matrícula activa na turma, e o estado do acesso. */
async function encarregadosDaTurma(c, turmaId) {
  return (await c.query(`
    SELECT a.id AS aluno_id, a.nome AS aluno, e.id AS encarregado_id, e.nome AS encarregado, e.telefone,
           CASE WHEN e.id IS NULL THEN NULL ELSE ${SQL_ESTADO_ACESSO('e')} END AS estado
    FROM matriculas m JOIN alunos a ON a.id = m.aluno_id
    LEFT JOIN LATERAL (SELECT e.* FROM aluno_encarregados ae JOIN encarregados e ON e.id = ae.encarregado_id
                       WHERE ae.aluno_id = a.id ORDER BY ae.principal DESC, e.criado_em LIMIT 1) e ON true
    WHERE m.turma_id = $1 AND m.estado = 'activa' ORDER BY a.nome`, [turmaId])).rows;
}

/** Ideia 10: quem já tem acesso ao portal na turma. */
export async function estadoAcessosTurma(bd, u, turmaId) {
  await turmaDosAcessos(bd, u, turmaId);
  const linhas = camel(await encarregadosDaTurma(bd, turmaId));
  const conta = (estado) => linhas.filter((l) => l.estado === estado).length;
  return { alunos: linhas, totais: { activo: conta('activo'), codigo: conta('codigo'), semAcesso: conta('sem_acesso'), semEncarregado: conta(null) } };
}

/**
 * Ideia 7: folhas de acesso da turma toda (para a reunião de pais). Gera um código para cada
 * encarregado principal ainda sem conta; um encarregado com vários filhos na turma recebe uma só folha.
 */
export async function codigosTurma(bd, u, chave, turmaId) {
  const t = await turmaDosAcessos(bd, u, turmaId);
  return bd.transaccao(async (c) => {
    const folhas = [];
    const feitos = new Set();
    let jaActivos = 0;
    let semEncarregado = 0;
    const semTelefone = [];
    for (const l of await encarregadosDaTurma(c, turmaId)) {
      if (!l.encarregado_id) { semEncarregado += 1; continue; }
      if (l.estado === 'activo') { jaActivos += 1; continue; }
      const e = (await c.query('SELECT * FROM encarregados WHERE id = $1', [l.encarregado_id])).rows[0];
      // Sem telemóvel, o código não serve: o acesso é o utilizador gerado na ficha do aluno
      if (!e.telefone_normalizado) { semTelefone.push({ encarregado: e.nome, aluno: l.aluno }); continue; }
      if (feitos.has(e.telefone_normalizado)) continue;
      feitos.add(e.telefone_normalizado);
      folhas.push(await folha(c, u, e, await novoCodigo(c, u, chave, e)));
    }
    return { turma: t.designacao, folhas, jaActivos, semEncarregado, semTelefone };
  });
}

// ----------------------------------------------------------------------------- Código no ecrã de entrada

/**
 * O código de activação escrito no ecrã de entrada, no lugar da palavra-passe (o erro mais comum: a folha
 * da escola traz o n.º de processo ou o telemóvel e um código, e a pessoa tenta entrar com os dois).
 * Se o código for válido, por usar e for desta pessoa, devolve para onde a levar: a página «Activar a conta»
 * com o identificador e o código. Não cria nem muda nada: a palavra-passe continua a ser escolhida lá.
 * Quem tem o código já o pode usar na activação, por isso isto não revela nada que ele não abra.
 */
export async function codigoNoLugarDaPalavraPasse(bd, chave, identificador, palavraPasse) {
  if (limpar(palavraPasse).length !== 8 || !/^[A-Za-z0-9-\s]+$/.test(String(palavraPasse).trim())) return null;
  const ca = (await bd.query(`
    SELECT a.numero_processo, e.telefone_normalizado
    FROM codigos_acesso ca LEFT JOIN alunos a ON a.id = ca.aluno_id LEFT JOIN encarregados e ON e.id = ca.encarregado_id
    WHERE ca.codigo_hash = $1 AND ca.usado_em IS NULL AND ca.expira_em > now()`, [hmac(chave, palavraPasse)])).rows[0];
  if (!ca) return null;
  if (ca.numero_processo && limpar(ca.numero_processo) === limpar(identificador)) {
    return { quem: 'aluno', numeroProcesso: ca.numero_processo, codigo: limpar(palavraPasse).replace(/^(.{4})/, '$1-') };
  }
  if (ca.telefone_normalizado && ca.telefone_normalizado === normalizarTelefone(identificador)) {
    return { quem: 'encarregado', telefone: String(identificador).trim(), codigo: limpar(palavraPasse).replace(/^(.{4})/, '$1-') };
  }
  return null;
}

// ----------------------------------------------------------------------------- Activar e recuperar (públicos)

/** Liga a conta a todas as fichas do mesmo encarregado na escola e anula os códigos por usar. */
async function ligarFichas(c, escolaId, telefoneNormalizado, utilizadorId) {
  const ids = (await c.query(`
    UPDATE encarregados SET utilizador_id = $3
    WHERE escola_id = $1 AND telefone_normalizado = $2 AND (utilizador_id IS NULL OR utilizador_id = $3) RETURNING id`,
  [escolaId, telefoneNormalizado, utilizadorId])).rows.map((r) => r.id);
  await c.query('UPDATE codigos_acesso SET usado_em = now() WHERE encarregado_id = ANY($1::uuid[]) AND usado_em IS NULL', [ids]);
}

/** Novo código de recuperação (mostrado uma só vez ao encarregado). */
async function novaRecuperacao(c, chave, utilizadorId) {
  const codigo = gerarCodigo(3);
  await c.query('UPDATE utilizadores SET recuperacao_hash = $2 WHERE id = $1', [utilizadorId, hmac(chave, `rec:${limpar(codigo)}`)]);
  return codigo;
}

/**
 * Activação pelo próprio encarregado: telemóvel + código + palavra-passe escolhida por ele.
 * Cria a conta (ou, se já a tinha, troca a palavra-passe) e entra logo no portal.
 */
export async function activar(bd, config, chave, dados) {
  return comBloqueio(bd, chaveEntrada('telefone', dados.telefone), () => activarConta(bd, config, chave, dados));
}

async function activarConta(bd, config, chave, { telefone, codigo, palavraPasse }) {
  const n = normalizarTelefone(telefone);
  const hash = await gerarHash(palavraPasse);
  const r = await bd.transaccao(async (c) => {
    const ca = (await c.query(`
      SELECT ca.id, e.*, es.estado AS escola_estado, cr.perfil AS criador_perfil
      FROM codigos_acesso ca JOIN encarregados e ON e.id = ca.encarregado_id JOIN escolas es ON es.id = ca.escola_id
      LEFT JOIN utilizadores cr ON cr.id = ca.criado_por
      WHERE ca.codigo_hash = $1 AND ca.usado_em IS NULL AND ca.expira_em > now() FOR UPDATE OF ca`, [hmac(chave, codigo)])).rows[0];
    // A mesma resposta para código errado, usado, caducado ou de outro número
    if (!ca || ca.telefone_normalizado !== n || ca.escola_estado !== 'activo') throw ERRO_ACTIVAR();

    let id = ca.utilizador_id;
    if (id) {
      const conta = (await c.query('SELECT estado FROM utilizadores WHERE id = $1', [id])).rows[0];
      // Um código dado por um professor não repõe a palavra-passe de uma conta que já existe
      if (conta.estado !== 'activo' || ca.criador_perfil === 'professor') throw ERRO_ACTIVAR();
      await c.query(`UPDATE utilizadores SET palavra_passe_hash = $2, trocar_palavra_passe = false,
        telefone = coalesce(telefone, $3) WHERE id = $1`, [id, hash, n]);
    } else {
      const outra = (await c.query('SELECT escola_id FROM utilizadores WHERE telefone = $1', [n])).rows[0];
      if (outra) {
        throw conflito(outra.escola_id === ca.escola_id
          ? 'Este número já tem uma conta nesta escola. Entre com o telemóvel e a palavra-passe.'
          : 'Este número já tem uma conta do PJschool noutra escola. Fale com a secretaria.');
      }
      // O email da ficha fica na conta se ainda não estiver a ser usado por outra
      const email = ca.email && !(await c.query('SELECT 1 FROM utilizadores WHERE lower(email) = lower($1)', [ca.email])).rows.length
        ? ca.email : null;
      id = (await c.query(`
        INSERT INTO utilizadores (escola_id, nome, email, telefone, perfil, palavra_passe_hash, trocar_palavra_passe)
        VALUES ($1, $2, $3, $4, 'encarregado', $5, false) RETURNING id`, [ca.escola_id, ca.nome, email, n, hash])).rows[0].id;
    }
    await ligarFichas(c, ca.escola_id, n, id);
    const codigoRecuperacao = await novaRecuperacao(c, chave, id);
    await registar(c, { id, escolaId: ca.escola_id }, { entidade: 'utilizador', entidadeId: id, accao: 'activar_conta_portal' });
    return { id, codigoRecuperacao };
  });
  return { ...iniciarSessao(config, await carregarUtilizador(bd, r.id)), codigoRecuperacao: r.codigoRecuperacao };
}

/** Recuperação automática: telemóvel + código de recuperação → palavra-passe nova e código novo. */
export async function recuperar(bd, config, chave, dados) {
  return comBloqueio(bd, chaveEntrada('telefone', dados.telefone), () => recuperarConta(bd, config, chave, dados));
}

async function recuperarConta(bd, config, chave, { telefone, codigo, palavraPasse }) {
  const n = normalizarTelefone(telefone);
  const u = (await bd.query(`SELECT u.id, u.recuperacao_hash, u.estado, e.estado AS escola_estado
    FROM utilizadores u LEFT JOIN escolas e ON e.id = u.escola_id WHERE u.telefone = $1`, [n])).rows[0];
  const esperado = Buffer.from(u?.recuperacao_hash ?? '0'.repeat(64), 'hex');
  const dado = Buffer.from(hmac(chave, `rec:${limpar(codigo)}`), 'hex');
  const certo = esperado.length === dado.length && timingSafeEqual(esperado, dado);
  if (!u || !u.recuperacao_hash || !certo || u.estado !== 'activo' || (u.escola_estado && u.escola_estado !== 'activo')) {
    await gastarTempo(palavraPasse);
    throw ERRO_RECUPERAR();
  }
  const hash = await gerarHash(palavraPasse);
  const codigoRecuperacao = await bd.transaccao(async (c) => {
    await c.query('UPDATE utilizadores SET palavra_passe_hash = $2, trocar_palavra_passe = false WHERE id = $1', [u.id, hash]);
    const novo = await novaRecuperacao(c, chave, u.id);
    const conta = await carregarUtilizador(c, u.id);
    await registar(c, conta, { entidade: 'utilizador', entidadeId: u.id, accao: 'recuperar_palavra_passe' });
    return novo;
  });
  return { ...iniciarSessao(config, await carregarUtilizador(bd, u.id)), codigoRecuperacao };
}

// ----------------------------------------------------------------------------- Pedidos de acesso

/**
 * Ideia 8: o encarregado pede o acesso com o n.º de processo do educando e o telemóvel.
 * A resposta é sempre a mesma (não revela se o processo ou o número existem).
 */
export async function pedirAcesso(bd, { nome, numeroProcesso, telefone }) {
  const n = normalizarTelefone(telefone);
  const alunos = (await bd.query(`SELECT a.id, a.escola_id FROM alunos a JOIN escolas e ON e.id = a.escola_id
    WHERE upper(a.numero_processo) = upper($1) AND a.estado = 'activo' AND e.estado = 'activo'`, [numeroProcesso.trim()])).rows;
  for (const a of alunos) {
    const repetido = (await bd.query(`SELECT 1 FROM pedidos_acesso WHERE aluno_id = $1 AND telefone = $2 AND estado = 'pendente'`,
      [a.id, n])).rows.length;
    if (!repetido) {
      await bd.query('INSERT INTO pedidos_acesso (escola_id, aluno_id, nome, telefone) VALUES ($1, $2, $3, $4)',
        [a.escola_id, a.id, nome, n]);
    }
  }
  return { mensagem: 'Pedido recebido. A secretaria da escola vai confirmar os dados e enviar-lhe o código de activação.' };
}

const SQL_PEDIDOS = `
  SELECT p.id, p.nome, p.telefone, p.criado_em, a.id AS aluno_id, a.nome AS aluno, a.numero_processo,
         (SELECT ${SQL_DESIGNACAO_TURMA} FROM matriculas m JOIN turmas t ON t.id = m.turma_id
            JOIN classes c ON c.id = t.classe_id JOIN classes_catalogo cc ON cc.codigo = c.codigo
          WHERE m.aluno_id = a.id AND m.estado = 'activa' ORDER BY m.criado_em DESC LIMIT 1) AS turma,
         (SELECT json_build_object('id', e.id, 'nome', e.nome, 'parentesco', ae.parentesco, 'acessoPortal', e.utilizador_id IS NOT NULL)
          FROM aluno_encarregados ae JOIN encarregados e ON e.id = ae.encarregado_id
          WHERE ae.aluno_id = a.id AND e.telefone_normalizado = p.telefone LIMIT 1) AS encarregado
  FROM pedidos_acesso p JOIN alunos a ON a.id = p.aluno_id`;

/** Pedidos por resolver da escola, com o encarregado registado com o mesmo número (se houver). */
export async function listarPedidos(bd, u) {
  return camel((await bd.query(`${SQL_PEDIDOS} WHERE p.escola_id = $1 AND p.estado = 'pendente' ORDER BY p.criado_em`,
    [u.escolaId])).rows);
}

/**
 * Aprovar gera o código para o encarregado com o mesmo número na ficha do aluno. Se o número do pedido
 * não estiver na ficha, a secretaria confirma com a família e corrige primeiro a ficha.
 */
export async function resolverPedido(bd, u, chave, id, { aprovar }) {
  return bd.transaccao(async (c) => {
    const p = camel((await c.query(`${SQL_PEDIDOS} WHERE p.id = $1 AND p.escola_id = $2 AND p.estado = 'pendente' FOR UPDATE OF p`,
      [id, u.escolaId])).rows)[0];
    if (!p) throw naoEncontrado('Pedido');
    let resultado = null;
    if (aprovar) {
      if (!p.encarregado) {
        throw regra('Este número não está na ficha do aluno. Confirme com a família e acrescente-o na ficha antes de aprovar.');
      }
      const e = (await c.query('SELECT * FROM encarregados WHERE id = $1', [p.encarregado.id])).rows[0];
      resultado = await folha(c, u, e, await novoCodigo(c, u, chave, e));
    }
    await c.query(`UPDATE pedidos_acesso SET estado = $2, resolvido_em = now(), resolvido_por = $3 WHERE id = $1`,
      [id, aprovar ? 'aprovado' : 'recusado', u.id]);
    await registar(c, u, { entidade: 'pedido_acesso', entidadeId: id, accao: aprovar ? 'aprovar' : 'recusar' });
    return { estado: aprovar ? 'aprovado' : 'recusado', acesso: resultado };
  });
}

/** Para o início da secretaria. */
export async function contarPedidos(bd, escolaId) {
  return (await bd.query(`SELECT count(*)::int AS n FROM pedidos_acesso WHERE escola_id = $1 AND estado = 'pendente'`,
    [escolaId])).rows[0].n;
}

// ----------------------------------------------------------------------------- Alunos

const ERRO_ACTIVAR_ALUNO = () => new ErroAplicacao(
  'O n.º de processo ou o código não estão certos, ou o código já foi usado ou caducou.', 400, 'CODIGO_INVALIDO');
const ERRO_RECUPERAR_ALUNO = () => new ErroAplicacao(
  'O n.º de processo ou o código de recuperação não estão certos.', 400, 'CODIGO_INVALIDO');

/** O aluno com a turma e o estado da conta, se for da escola (e, para o professor, da turma que dirige). */
async function alunoDosAcessos(bd, u, alunoId) {
  const a = (await bd.query(`
    SELECT a.id, a.nome, a.numero_processo, a.utilizador_id, us.estado AS conta_estado, m.turma_id, ${SQL_DESIGNACAO_TURMA} AS turma
    FROM alunos a LEFT JOIN utilizadores us ON us.id = a.utilizador_id
    LEFT JOIN matriculas m ON m.aluno_id = a.id AND m.estado = 'activa'
      AND m.ano_lectivo_id = (SELECT id FROM anos_lectivos WHERE escola_id = a.escola_id AND activo)
    LEFT JOIN turmas t ON t.id = m.turma_id LEFT JOIN classes cl ON cl.id = t.classe_id
    LEFT JOIN classes_catalogo cc ON cc.codigo = cl.codigo
    WHERE a.id = $1 AND a.escola_id = $2 AND a.estado = 'activo'`, [alunoId, u.escolaId])).rows[0];
  if (!a || (u.perfil === 'professor' && !u.turmasDirigidas.includes(a.turma_id))) throw naoEncontrado('Aluno');
  return a;
}

/**
 * Código de activação do aluno. Na primeira activação, os anteriores continuam válidos até caducarem;
 * se o aluno já tem conta (repor a palavra-passe), vale 72 horas e anula os anteriores por usar.
 */
async function novoCodigoAluno(c, u, chave, aluno) {
  const temConta = Boolean(aluno.utilizador_id);
  if (temConta) await c.query('UPDATE codigos_acesso SET usado_em = now() WHERE usado_em IS NULL AND aluno_id = $1', [aluno.id]);
  const codigo = gerarCodigo(2);
  const r = (await c.query(`
    INSERT INTO codigos_acesso (escola_id, aluno_id, codigo_hash, criado_por, expira_em)
    VALUES ($1, $2, $3, $4, now() + $5::interval) RETURNING expira_em`,
  [u.escolaId, aluno.id, hmac(chave, codigo), u.id, validade(temConta)])).rows[0];
  await registar(c, u, { entidade: 'aluno', entidadeId: aluno.id, accao: 'codigo_acesso_portal' });
  return {
    codigo, expiraEm: r.expira_em,
    aluno: { id: aluno.id, nome: aluno.nome, numeroProcesso: aluno.numero_processo, turma: aluno.turma, contaActiva: aluno.utilizador_id !== null },
  };
}

/** Ficha do aluno ou painel do director de turma: «Código de acesso do aluno». */
export async function codigoAluno(bd, u, chave, alunoId) {
  const a = await alunoDosAcessos(bd, u, alunoId);
  if (u.perfil === 'professor' && a.utilizador_id && a.conta_estado === 'activo') throw regra(`O aluno ${CONTA_JA_ACTIVA}`);
  return bd.transaccao(async (c) => {
    const escola = (await c.query('SELECT nome FROM escolas WHERE id = $1', [u.escolaId])).rows[0];
    return { ...(await novoCodigoAluno(c, u, chave, a)), escola: { nome: escola.nome } };
  });
}

/** Códigos para os alunos da turma ainda sem conta (folhas para distribuir na aula). */
export async function codigosAlunosTurma(bd, u, chave, turmaId) {
  const t = await turmaDosAcessos(bd, u, turmaId);
  return bd.transaccao(async (c) => {
    const alunos = (await c.query(`
      SELECT a.id, a.nome, a.numero_processo, a.utilizador_id, $2::text AS turma
      FROM matriculas m JOIN alunos a ON a.id = m.aluno_id
      WHERE m.turma_id = $1 AND m.estado = 'activa' AND a.estado = 'activo' ORDER BY a.nome`, [turmaId, t.designacao])).rows;
    const escola = (await c.query('SELECT nome FROM escolas WHERE id = $1', [u.escolaId])).rows[0];
    const folhas = [];
    for (const a of alunos.filter((x) => !x.utilizador_id)) folhas.push(await novoCodigoAluno(c, u, chave, a));
    return { turma: t.designacao, escola: { nome: escola.nome }, folhas, jaActivos: alunos.length - folhas.length };
  });
}

/**
 * Activação pelo próprio aluno: n.º de processo + código + palavra-passe escolhida por ele.
 * Cria a conta (sem email) ou, se já a tinha, troca a palavra-passe, e entra logo no portal.
 */
export async function activarAluno(bd, config, chave, dados) {
  return comBloqueio(bd, chaveEntrada('processo', dados.numeroProcesso), () => activarContaAluno(bd, config, chave, dados));
}

async function activarContaAluno(bd, config, chave, { numeroProcesso, codigo, palavraPasse }) {
  const hash = await gerarHash(palavraPasse);
  const r = await bd.transaccao(async (c) => {
    const ca = (await c.query(`
      SELECT ca.id AS codigo_id, a.*, es.estado AS escola_estado, cr.perfil AS criador_perfil
      FROM codigos_acesso ca JOIN alunos a ON a.id = ca.aluno_id JOIN escolas es ON es.id = ca.escola_id
      LEFT JOIN utilizadores cr ON cr.id = ca.criado_por
      WHERE ca.codigo_hash = $1 AND ca.usado_em IS NULL AND ca.expira_em > now() FOR UPDATE OF ca`, [hmac(chave, codigo)])).rows[0];
    // A mesma resposta para código errado, usado, caducado ou de outro aluno
    if (!ca || limpar(ca.numero_processo) !== limpar(numeroProcesso) || ca.escola_estado !== 'activo' || ca.estado !== 'activo') {
      throw ERRO_ACTIVAR_ALUNO();
    }
    let id = ca.utilizador_id;
    if (id) {
      const conta = (await c.query('SELECT estado FROM utilizadores WHERE id = $1', [id])).rows[0];
      if (conta.estado !== 'activo' || ca.criador_perfil === 'professor') throw ERRO_ACTIVAR_ALUNO();
      await c.query('UPDATE utilizadores SET palavra_passe_hash = $2, trocar_palavra_passe = false WHERE id = $1', [id, hash]);
    } else {
      id = (await c.query(`
        INSERT INTO utilizadores (escola_id, nome, perfil, palavra_passe_hash, trocar_palavra_passe)
        VALUES ($1, $2, 'aluno', $3, false) RETURNING id`, [ca.escola_id, ca.nome, hash])).rows[0].id;
      await c.query('UPDATE alunos SET utilizador_id = $2 WHERE id = $1', [ca.id, id]);
    }
    await c.query('UPDATE codigos_acesso SET usado_em = now() WHERE aluno_id = $1 AND usado_em IS NULL', [ca.id]);
    const codigoRecuperacao = await novaRecuperacao(c, chave, id);
    await registar(c, { id, escolaId: ca.escola_id }, { entidade: 'utilizador', entidadeId: id, accao: 'activar_conta_portal' });
    return { id, codigoRecuperacao };
  });
  return { ...iniciarSessao(config, await carregarUtilizador(bd, r.id)), codigoRecuperacao: r.codigoRecuperacao };
}

/** Contas de aluno com este n.º de processo (o mesmo número pode existir em escolas diferentes). */
export async function contasPorProcesso(bd, numeroProcesso) {
  return (await bd.query(`
    SELECT u.id, u.palavra_passe_hash, u.recuperacao_hash, u.estado, e.estado AS escola_estado
    FROM alunos a JOIN utilizadores u ON u.id = a.utilizador_id JOIN escolas e ON e.id = a.escola_id
    WHERE upper(regexp_replace(a.numero_processo, '[^A-Za-z0-9]', '', 'g')) = $1 AND u.perfil = 'aluno'
    LIMIT 5`, [limpar(numeroProcesso)])).rows;
}

/** Recuperação automática do aluno: n.º de processo + código de recuperação → palavra-passe nova. */
export async function recuperarAluno(bd, config, chave, dados) {
  return comBloqueio(bd, chaveEntrada('processo', dados.numeroProcesso), () => recuperarContaAluno(bd, config, chave, dados));
}

async function recuperarContaAluno(bd, config, chave, { numeroProcesso, codigo, palavraPasse }) {
  const dado = Buffer.from(hmac(chave, `rec:${limpar(codigo)}`), 'hex');
  const u = (await contasPorProcesso(bd, numeroProcesso)).find((x) => {
    if (!x.recuperacao_hash) return false;
    const esperado = Buffer.from(x.recuperacao_hash, 'hex');
    return esperado.length === dado.length && timingSafeEqual(esperado, dado);
  });
  if (!u || u.estado !== 'activo' || u.escola_estado !== 'activo') {
    await gastarTempo(palavraPasse);
    throw ERRO_RECUPERAR_ALUNO();
  }
  const hash = await gerarHash(palavraPasse);
  const codigoRecuperacao = await bd.transaccao(async (c) => {
    await c.query('UPDATE utilizadores SET palavra_passe_hash = $2, trocar_palavra_passe = false WHERE id = $1', [u.id, hash]);
    const novo = await novaRecuperacao(c, chave, u.id);
    const conta = await carregarUtilizador(c, u.id);
    await registar(c, conta, { entidade: 'utilizador', entidadeId: u.id, accao: 'recuperar_palavra_passe' });
    return novo;
  });
  return { ...iniciarSessao(config, await carregarUtilizador(bd, u.id)), codigoRecuperacao };
}
