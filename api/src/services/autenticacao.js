import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { randomBytes, randomUUID } from 'node:crypto';
import { ErroAplicacao, regra } from '../middleware/erros.js';
import { registar } from './auditoria.js';
import { normalizarTelefone, telefoneValido } from '../util/telefone.js';
import { chaveEntrada, comBloqueio } from './tentativas.js';
import { problemaPalavraPasse } from '../validacao/palavraPasse.js';
import { consultaPreparada } from '../infra/ligacao.js';
import { CodigoAcesso } from '../dominio/acessos/CodigoAcesso.js';
import { Perfil } from '../dominio/utilizadores/index.js';

const CUSTO_BCRYPT = 12;
const EMISSOR = 'gestao-escolar-api';
const AUDIENCIA = 'gestao-escolar-web';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Hash fictício: quando o email não existe, comparamos na mesma para o tempo de resposta
// não revelar se a conta existe (OWASP A07).
let hashFicticio;
const obterHashFicticio = async () => (hashFicticio ??= await bcrypt.hash('conta-inexistente', CUSTO_BCRYPT));

export const gerarHash = (palavraPasse) => bcrypt.hash(palavraPasse, CUSTO_BCRYPT);

/** Palavra-passe provisória legível (12 caracteres, sem 0/O/1/l). */
export function gerarPalavraPasseProvisoria() {
  const alfabeto = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return [...randomBytes(12)].map((b) => alfabeto[b % alfabeto.length]).join('');
}

/**
 * Palavra-passe gerada pelo sistema para as contas da escola (fixa, gerida pelo director): 10 caracteres
 * sem os que se confundem (0/O, 1/l/I), com maiúsculas, minúsculas e números, e que passa a regra das
 * palavras-passe (sem sequências nem palavras comuns).
 */
export function gerarSenha() {
  const alfabeto = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (;;) {
    // 56 símbolos: rejeitamos os bytes ≥ 224 para não haver viés no módulo
    const s = [...randomBytes(24)].filter((b) => b < 224).slice(0, 10).map((b) => alfabeto[b % 56]).join('');
    if (s.length === 10 && /[a-z]/.test(s) && /[A-Z]/.test(s) && /\d/.test(s) && !problemaPalavraPasse(s)) return s;
  }
}

/**
 * Código das credenciais do aluno e do encarregado (oito letras e algarismos, «QBM4-WFQZ»), que serve de
 * palavra-passe provisória: devolve-o na forma com que foi gravado, em maiúsculas e com o hífen, para a
 * pessoa poder escrevê-lo em minúsculas ou sem o hífen. Devolve null se o texto não tiver esse formato.
 */
export const codigoProvisorio = (texto) => CodigoAcesso.comoPalavraPasseProvisoria(texto);

/** Nome de utilizador gerado: «PJ» + 6 letras e números (sem I, O, 0 e 1). */
export const NOME_UTILIZADOR = /^PJ[A-HJ-NP-Z2-9]{6}$/i;

const CREDENCIAIS_ERRADAS = (como) => new ErroAplicacao({
  utilizador: 'Utilizador ou palavra-passe incorrectos.',
  email: 'Email ou palavra-passe incorrectos.',
  telefone: 'Telemóvel ou palavra-passe incorrectos.',
  processo: 'N.º de processo ou palavra-passe incorrectos.',
}[como], 401);

const SQL_CONTA = `SELECT u.id, u.palavra_passe_hash, u.estado, u.trocar_palavra_passe, e.estado AS escola_estado
  FROM utilizadores u LEFT JOIN escolas e ON e.id = u.escola_id`;

/**
 * Contas que correspondem ao identificador escrito no ecrã de entrada: o email; o nome de utilizador
 * gerado (PJ…, equipa da escola); o número de telemóvel
 * (encarregados); o utilizador gerado do encarregado sem telemóvel; ou o n.º de processo (alunos, cuja conta pode não ter email). O mesmo n.º de processo
 * pode existir em escolas diferentes: a palavra-passe decide qual é.
 */
async function contasDoIdentificador(bd, identificador) {
  if (identificador.includes('@')) {
    return (await bd.query(`${SQL_CONTA} WHERE lower(u.email) = lower($1)`, [identificador])).rows;
  }
  // Nome de utilizador gerado (PJ…), sem distinguir maiúsculas
  if (NOME_UTILIZADOR.test(identificador)) {
    const porNome = (await bd.query(`${SQL_CONTA} WHERE u.nome_utilizador = $1`, [identificador.toUpperCase()])).rows;
    if (porNome.length) return porNome;
  }
  const porTelefone = (await bd.query(`${SQL_CONTA} WHERE u.telefone = $1`, [normalizarTelefone(identificador)])).rows;
  if (porTelefone.length) return porTelefone;
  const processo = identificador.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!processo) return [];
  // Encarregado sem telemóvel: o utilizador gerado (n.º de processo do educando + dois algarismos, ex.: LDA-101-0008-01)
  const encarregados = /\d{2}$/.test(processo) ? (await bd.query(`${SQL_CONTA}
    WHERE u.perfil = 'encarregado' AND u.nome_utilizador IS NOT NULL
      AND regexp_replace(u.nome_utilizador, '[^A-Z0-9]', '', 'g') = $1 LIMIT 5`, [processo])).rows : [];
  const alunos = (await bd.query(`${SQL_CONTA} JOIN alunos a ON a.utilizador_id = u.id
    WHERE upper(regexp_replace(a.numero_processo, '[^A-Za-z0-9]', '', 'g')) = $1 AND u.perfil = 'aluno' LIMIT 5`, [processo])).rows;
  return [...encarregados, ...alunos];
}

/**
 * Opções do ecrã de entrada e os perfis de conta que cada uma aceita: uma por cada conta que o director
 * cria (subdirectores, coordenação, secretaria, professores), mais o director, o aluno e o encarregado.
 * A administração da plataforma entra pela opção «Director».
 */
export const ENTRADAS = {
  director: { opcao: 'Director', de: 'do director', perfis: ['director', 'admin_plataforma'] },
  subdirector_pedagogico: { opcao: 'Subdirector pedagógico', de: 'do subdirector pedagógico', perfis: ['subdirector_pedagogico'] },
  subdirector_administrativo: { opcao: 'Subdirector administrativo', de: 'do subdirector administrativo', perfis: ['subdirector_administrativo'] },
  coordenador: { opcao: 'Coordenador', de: 'da coordenação', perfis: ['coordenador'] },
  professor: { opcao: 'Professor', de: 'de um professor', perfis: ['professor'] },
  secretaria: { opcao: 'Secretária', de: 'da secretaria', perfis: ['secretaria'] },
  aluno: { opcao: 'Aluno', de: 'de um aluno', perfis: ['aluno'] },
  encarregado: { opcao: 'Encarregado', de: 'de um encarregado de educação', perfis: ['encarregado'] },
};

/**
 * RF05: login. Devolve o token e os dados da sessão.
 * Com `perfil` (a opção escolhida no ecrã de entrada), a conta tem de ser desse perfil: se não for,
 * não entra e a mensagem indica a opção certa. Isto só se verifica depois de a palavra-passe estar
 * certa, para não revelar o perfil de uma conta a quem não a conhece.
 */
export async function entrar(bd, config, { email, palavraPasse, perfil }) {
  // O campo aceita o email, o nome de utilizador (PJ…), o número de telemóvel (encarregados) ou o n.º de processo (alunos)
  const identificador = email.trim();
  // A mensagem depende só do que foi escrito (e da opção escolhida), nunca de a conta existir
  const como = identificador.includes('@') ? 'email'
    : NOME_UTILIZADOR.test(identificador) && perfil !== 'aluno' ? 'utilizador'
      // O encarregado sem telemóvel entra com o utilizador gerado (LDA-101-0008-01)
      : perfil === 'encarregado' && (/[a-z]/i.test(identificador) || !telefoneValido(identificador)) ? 'utilizador'
        : perfil === 'aluno' || /[a-z]/i.test(identificador) ? 'processo' : 'telefone';
  // Além do limite por IP, cada identificador fica bloqueado ao fim de várias tentativas falhadas
  const utilizador = await comBloqueio(bd, chaveEntrada(como, identificador), () => verificarCredenciais(bd, identificador, palavraPasse, como));
  if (perfil && !ENTRADAS[perfil].perfis.includes(utilizador.perfil)) {
    const certa = Object.values(ENTRADAS).find((x) => x.perfis.includes(utilizador.perfil));
    throw new ErroAplicacao(
      `Esta conta não é ${ENTRADAS[perfil].de}. Para entrar com ela, escolha a opção «${certa?.opcao ?? 'Director'}».`,
      403, 'PERFIL_DIFERENTE');
  }
  return iniciarSessao(config, utilizador);
}

/** A conta com este identificador e esta palavra-passe, activa e de uma escola activa (senão, 401). */
async function verificarCredenciais(bd, identificador, palavraPasse, como) {
  const contas = await contasDoIdentificador(bd, identificador);
  // A palavra-passe provisória do aluno e do encarregado (o código da escola) aceita minúsculas e falta do hífen
  const provisoria = codigoProvisorio(palavraPasse);
  let u = null;
  for (const c of contas) {
    if (await bcrypt.compare(palavraPasse, c.palavra_passe_hash)
      || (provisoria && provisoria !== palavraPasse && c.trocar_palavra_passe && await bcrypt.compare(provisoria, c.palavra_passe_hash))) {
      u = c; break;
    }
  }
  if (!contas.length) await bcrypt.compare(palavraPasse, await obterHashFicticio());
  // A mesma mensagem para conta inexistente, palavra-passe errada, conta ou escola inactiva
  if (!u || u.estado !== 'activo' || (u.escola_estado && u.escola_estado !== 'activo')) {
    throw CREDENCIAIS_ERRADAS(como);
  }
  return carregarUtilizador(bd, u.id);
}

/**
 * Uma sessão dura no máximo 7 dias desde a última entrada com a palavra-passe (ou o código de activação ou
 * de recuperação): renovar troca o token, mas não estende este limite. Fora dele, é preciso entrar de novo.
 */
export const SESSAO_MAXIMA_S = 7 * 24 * 60 * 60;

/**
 * Token e dados da sessão de um utilizador já verificado.
 * @param {{ desde?: number }} [opcoes] desde: quando a pessoa entrou (segundos), para a renovação manter o limite
 */
export function iniciarSessao(config, utilizador, { desde } = {}) {
  const agora = Math.floor(Date.now() / 1000);
  const inicio = desde ?? agora;
  const limite = inicio + SESSAO_MAXIMA_S;
  if (limite <= agora) throw new ErroAplicacao('A sessão expirou. Entre de novo com a palavra-passe.', 401);
  // sv: versão da sessão; muda com a palavra-passe e invalida os tokens emitidos antes
  // jti: identifica este token, para o «Sair» o poder terminar no servidor (sessoes_terminadas)
  // auth_time: quando a pessoa entrou (RFC 9068 / OpenID); a renovação mantém-no
  const assinar = (exp) => jwt.sign({ sv: utilizador.sessaoVersao ?? 0, auth_time: inicio, ...(exp ? { exp } : {}) },
    config.jwt.segredo, {
      algorithm: 'HS256', subject: utilizador.id, issuer: EMISSOR, audience: AUDIENCIA, jwtid: randomUUID(),
      ...(exp ? {} : { expiresIn: config.jwt.expira }),
    });
  let token = assinar();
  if (jwt.decode(token).exp > limite) token = assinar(limite);
  return { token, utilizador: sessao(utilizador) };
}

/** Compara a palavra-passe com um hash fictício (tempo de resposta igual quando a conta não existe). */
export const gastarTempo = async (palavraPasse) => bcrypt.compare(palavraPasse, await obterHashFicticio());

/** Verifica o token: algoritmo fixo, emissor e audiência (RFC 8725). Devolve o id do utilizador e a versão da sessão. */
export function verificarToken(config, token) {
  try {
    const dados = jwt.verify(token, config.jwt.segredo, { algorithms: ['HS256'], issuer: EMISSOR, audience: AUDIENCIA });
    const jti = typeof dados.jti === 'string' && UUID.test(dados.jti) ? dados.jti : null;
    // Tokens anteriores ao auth_time: conta-se desde que foram emitidos
    const desde = Number.isInteger(dados.auth_time) ? dados.auth_time : dados.iat;
    return { id: dados.sub, versao: Number.isInteger(dados.sv) ? dados.sv : 0, jti, expira: dados.exp, desde };
  } catch {
    throw new ErroAplicacao('Sessão inválida ou expirada.', 401);
  }
}

/**
 * Lê o utilizador da base de dados em cada pedido: perfil, escola e estado nunca vêm do token.
 * Devolve undefined se não existir.
 */
export async function carregarUtilizador(bd, id) {
  const { rows } = await consultaPreparada(bd, 'auth.utilizador',
    `SELECT u.id, u.nome, u.email, u.telefone, u.perfil, u.escola_id, u.estado, u.trocar_palavra_passe, u.sessao_versao,
            u.nome_utilizador, u.senha_gerida,
            e.nome AS escola_nome, e.estado AS escola_estado, p.id AS professor_id,
            coalesce((SELECT array_agg(t.id::text) FROM turmas t WHERE t.director_turma_id = p.id), '{}'::text[])
              AS turmas_dirigidas
     FROM utilizadores u
     LEFT JOIN escolas e     ON e.id = u.escola_id
     LEFT JOIN professores p ON p.utilizador_id = u.id
     WHERE u.id = $1`, [id]);
  const r = rows[0];
  if (!r) return undefined;
  return {
    id: r.id, nome: r.nome, email: r.email, telefone: r.telefone, perfil: r.perfil, estado: r.estado,
    escolaId: r.escola_id, escola: r.escola_id ? { id: r.escola_id, nome: r.escola_nome, estado: r.escola_estado } : null,
    professorId: r.professor_id, turmasDirigidas: r.turmas_dirigidas, trocarPalavraPasse: r.trocar_palavra_passe,
    sessaoVersao: r.sessao_versao, nomeUtilizador: r.nome_utilizador, senhaGerida: r.senha_gerida,
  };
}

/**
 * Dados da sessão enviados ao front-end (UtilizadorSessao). `permissoes` e `painel` vêm do perfil
 * (Fase 2, F2.5): o front-end usa-os no menu e nas guardas das rotas; o servidor continua a verificar tudo.
 */
export function sessao(u) {
  const perfil = Perfil.de(u);
  return {
    id: u.id, nome: u.nome, email: u.email, telefone: u.telefone ?? null, perfil: u.perfil,
    nomeUtilizador: u.nomeUtilizador ?? null, senhaGerida: Boolean(u.senhaGerida),
    escola: u.escola ? { id: u.escola.id, nome: u.escola.nome } : null,
    trocarPalavraPasse: u.trocarPalavraPasse, turmasDirigidas: u.turmasDirigidas, professorId: u.professorId ?? null,
    permissoes: perfil.permissoes(), painel: perfil.painel(),
  };
}

/**
 * RF06: alterar a própria palavra-passe. As sessões abertas noutros aparelhos terminam;
 * devolve um token novo para este continuar.
 */
export async function alterarPalavraPasse(bd, config, u, { actual, nova }) {
  // A palavra-passe gerada pelo sistema é fixa: só o director a repõe (lista em PDF do director)
  if (u.senhaGerida) throw regra('A sua palavra-passe é gerida pelo director da escola. Para a mudar, peça-lhe que a reponha.');
  const { rows } = await bd.query('SELECT palavra_passe_hash FROM utilizadores WHERE id = $1', [u.id]);
  if (!(await bcrypt.compare(actual, rows[0].palavra_passe_hash))) throw regra('A palavra-passe actual está incorrecta.');
  if (actual === nova) throw regra('A nova palavra-passe tem de ser diferente da actual.');
  await bd.transaccao(async (c) => {
    await c.query('UPDATE utilizadores SET palavra_passe_hash = $2, trocar_palavra_passe = false WHERE id = $1',
      [u.id, await gerarHash(nova)]);
    await registar(c, u, { entidade: 'utilizador', entidadeId: u.id, accao: 'alterar_palavra_passe' });
  });
  return iniciarSessao(config, await carregarUtilizador(bd, u.id));
}

/** O token já foi terminado com «Sair»? */
export async function sessaoTerminada(bd, jti) {
  if (!jti) return false;
  const { rows } = await consultaPreparada(bd, 'auth.sessao-terminada', `SELECT 1 FROM sessoes_terminadas WHERE jti = $1`, [jti]);
  return rows.length > 0;
}

/**
 * «Sair»: o token deixa de valer no servidor (fica em sessoes_terminadas até expirar).
 * Um token antigo, emitido antes de haver jti, não se distingue dos outros da mesma conta:
 * nesse caso terminam todas as sessões da conta (versão da sessão + 1).
 */
export async function terminarSessao(bd, u, { jti, expira }) {
  if (jti) {
    await bd.query(
      `INSERT INTO sessoes_terminadas (jti, utilizador_id, expira) VALUES ($1, $2, to_timestamp($3)) ON CONFLICT DO NOTHING`,
      [jti, u.id, expira]);
    await bd.query(`DELETE FROM sessoes_terminadas WHERE expira < now()`);
  } else {
    await bd.query(`UPDATE utilizadores SET sessao_versao = sessao_versao + 1 WHERE id = $1`, [u.id]);
  }
}

/**
 * «Sair» feito sem rede: só chega o jti (o telemóvel não guarda o token depois de sair).
 * Fica terminado por 30 dias, mais do que dura qualquer sessão. Um jti inventado não termina nada.
 */
export async function terminarSessaoPendente(bd, jti) {
  await bd.query(
    `INSERT INTO sessoes_terminadas (jti, expira) VALUES ($1, now() + interval '30 days') ON CONFLICT DO NOTHING`, [jti]);
}
