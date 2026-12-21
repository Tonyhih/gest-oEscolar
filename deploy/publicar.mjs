// Publica o projecto Docker "pjschool" na VPS da Hostinger, pela API do Docker Manager.
// Corre no GitHub Actions (workflow vps.yml). Os segredos chegam por variáveis de ambiente e
// nunca são escritos no registo: só se mostram estados e nomes de contentores.
import { readFile } from 'node:fs/promises';

const env = process.env;
const BASE = `${env.HOSTINGER_API_BASE || 'https://developers.hostinger.com'}/api/vps/v1/virtual-machines`;
const PROJECTO = 'pjschool';
const PAUSA = Number(env.PUBLICAR_PAUSA_MS || 10_000);

if (!env.HOSTINGER_API_TOKEN) {
  console.log('HOSTINGER_API_TOKEN não está definido: publicação na VPS saltada.');
  process.exit(0);
}

const obrigatorias = ['VPS_ID', 'DOMINIOS', 'CORS_ORIGENS', 'DATABASE_URL', 'DATABASE_URL_MIGRACOES', 'VERSAO'];
const emFalta = obrigatorias.filter((n) => !env[n]);
if (emFalta.length) {
  console.error(`Faltam variáveis: ${emFalta.join(', ')} (ver docs/10-vps-hostinger.md).`);
  process.exit(1);
}
if (!/^\d+$/.test(env.VPS_ID)) {
  console.error('VPS_ID deve ser o número da máquina virtual.');
  process.exit(1);
}

// Ficheiro .env do projecto: valores entre plicas, que o Compose lê literalmente (sem interpolar $).
const variaveis = {
  VERSAO: env.VERSAO,
  DOMINIOS: env.DOMINIOS,
  CORS_ORIGENS: env.CORS_ORIGENS,
  JWT_EXPIRA: env.JWT_EXPIRA || '7d',
  BD_POOL_MAX: env.BD_POOL_MAX || '10',
  PDF_TRABALHADORES: env.PDF_TRABALHADORES || '',
  PDF_FILA_MAX: env.PDF_FILA_MAX || '',
  PDF_TEMPO_MAX_MS: env.PDF_TEMPO_MAX_MS || '',
  DATABASE_URL: env.DATABASE_URL,
  DATABASE_URL_MIGRACOES: env.DATABASE_URL_MIGRACOES,
  APP_URL: env.APP_URL || '',
  EMAIL_REMETENTE: env.EMAIL_REMETENTE || '',
  RESEND_API_KEY: env.RESEND_API_KEY || '',
};
for (const [nome, valor] of Object.entries(variaveis)) {
  if (/['\n\r]/.test(valor)) {
    console.error(`O valor de ${nome} não pode conter plicas nem quebras de linha.`);
    process.exit(1);
  }
}
const ambiente = Object.entries(variaveis).map(([n, v]) => `${n}='${v}'`).join('\n') + '\n';
const compose = await readFile(new URL('./docker-compose.yml', import.meta.url), 'utf8');
if (compose.length > 8192 || ambiente.length > 8192) {
  console.error('O compose ou o .env passa do limite de 8192 caracteres da API.');
  process.exit(1);
}

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(metodo, caminho, corpo) {
  const resposta = await fetch(`${BASE}/${env.VPS_ID}${caminho}`, {
    method: metodo,
    headers: {
      Authorization: `Bearer ${env.HOSTINGER_API_TOKEN}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const texto = await resposta.text();
  if (!resposta.ok) {
    // A mensagem de erro da Hostinger não contém o token nem o .env enviado.
    throw new Error(`${metodo} ${caminho} → HTTP ${resposta.status}: ${texto.slice(0, 300)}`);
  }
  return texto ? JSON.parse(texto) : null;
}

console.log(`A publicar ${PROJECTO} (${env.VERSAO}) na VPS ${env.VPS_ID}…`);
const accao = await api('POST', '/docker', { project_name: PROJECTO, content: compose, environment: ambiente });
const idAccao = accao?.id ?? accao?.data?.id;
console.log(`Acção criada: ${idAccao ?? '(sem id)'} — estado ${accao?.state ?? '?'}`);

// 1) Esperar que a acção termine (até 10 minutos).
if (idAccao) {
  for (let i = 0; i < 60; i += 1) {
    await esperar(PAUSA);
    const a = await api('GET', `/actions/${idAccao}`);
    const estado = a?.state ?? a?.data?.state;
    console.log(`Acção ${idAccao}: ${estado}`);
    if (estado === 'success') break;
    if (estado === 'error' || estado === 'failed') {
      console.error('A acção de publicação falhou. Ver os registos no hPanel → VPS → Docker Manager.');
      process.exit(1);
    }
  }
}

// 2) Confirmar que os dois contentores estão a correr (lista vazia = falhou).
for (let i = 0; i < 30; i += 1) {
  const resposta = await api('GET', `/docker/${PROJECTO}/containers`);
  const lista = Array.isArray(resposta) ? resposta : (resposta?.data ?? []);
  const resumo = lista.map((c) => `${c.name ?? c.service ?? '?'}=${c.state ?? c.status ?? '?'}`);
  console.log(`Contentores: ${resumo.join(', ') || '(nenhum)'}`);
  const aCorrer = lista.filter((c) => /running|up/i.test(`${c.state ?? ''} ${c.status ?? ''}`));
  if (lista.length >= 2 && aCorrer.length === lista.length) {
    console.log('Publicação concluída.');
    process.exit(0);
  }
  await esperar(PAUSA);
}
console.error('Os contentores não ficaram todos a correr em 5 minutos.');
process.exit(1);
