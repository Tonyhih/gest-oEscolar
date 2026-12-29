import { z } from 'zod';
import { lerPrivada, lerPublica } from '../infra/facturacao/assinatura.js';

/** As variáveis da PJ Facturação. */
const PJF = ['PJF_ENDERECO', 'PJF_PROGRAMA', 'PJF_PRIVADA', 'PJF_AVISOS_PUBLICA'];
/** Vazio (o Compose passa "" quando não há valor) conta como não definido. */
const opcional = (tipo) => z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), tipo.optional());
const serve = (ler) => (chave) => { try { ler(chave); return true; } catch { return false; } };

const esquema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL em falta'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET tem de ter pelo menos 32 caracteres'),
  JWT_EXPIRA: z.string().default('7d'),
  CORS_ORIGENS: z.string().default('http://localhost:5173'),
  // Ligações em simultâneo à base de dados: cada pedido usa uma do princípio ao fim (fase 1, docs/09)
  BD_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  // Envio de emails (confirmação do email e recuperação da palavra-passe): chave do Resend e remetente.
  // Sem chave, em produção, o envio fica desligado; as páginas dizem-no.
  // Vazio (o Compose passa "" quando não há valor) conta como não definido
  RESEND_API_KEY: z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.string().trim().optional()),
  EMAIL_REMETENTE: z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.string().trim().default('PJschool <nao-responder@mail.pjschool.tech>')),
  // PJ Facturação, o programa que emite as facturas (RF122). As quatro ou nenhuma: sem elas não se fala com ela
  PJF_ENDERECO: opcional(z.string().trim().url()),
  PJF_PROGRAMA: opcional(z.string().trim().uuid()),
  PJF_PRIVADA: opcional(z.string().trim().refine(serve(lerPrivada), 'não é uma chave Ed25519 (PKCS8 em base64)')),
  PJF_AVISOS_PUBLICA: opcional(z.string().trim().refine(serve(lerPublica), 'não é uma chave Ed25519 (SPKI em base64)')),
  // Endereço do front-end usado nas ligações dos emails (por omissão, a primeira origem de CORS_ORIGENS)
  APP_URL: z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.string().trim().url().optional()),
}).superRefine((e, ctx) => {
  const faltam = PJF.filter((c) => !e[c]);
  if (faltam.length && faltam.length < PJF.length) ctx.addIssue({ code: 'custom', path: [faltam[0]], message: `falta (com a PJ Facturação são precisas as quatro: ${PJF.join(', ')})` });
});

// Segredos que estão no repositório (exemplo e testes): em produção seriam conhecidos de toda a gente
const SEGREDOS_PUBLICOS = ['troque-por-um-segredo-com-pelo-menos-32-caracteres', 'segredo-de-teste-com-mais-de-32-caracteres'];

/**
 * Revisão de segurança, etapa 11: em produção, recusa configurações que funcionam mas são inseguras.
 * Devolve a lista de problemas (vazia se estiver tudo bem). Nunca inclui o valor do segredo.
 */
export function problemasProducao(e) {
  if (e.NODE_ENV !== 'production') return [];
  const problemas = [];
  if (SEGREDOS_PUBLICOS.includes(e.JWT_SECRET)) problemas.push('JWT_SECRET: é o valor de exemplo do repositório; gere um segredo próprio');
  const origens = e.CORS_ORIGENS.split(',').map((o) => o.trim()).filter(Boolean);
  if (origens.includes('*')) problemas.push('CORS_ORIGENS: «*» autorizaria qualquer site; indique só o endereço do front-end');
  if (origens.some((o) => /^https?:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(o))) {
    problemas.push('CORS_ORIGENS: localhost só serve para desenvolvimento; indique só o endereço do front-end');
  }
  if (origens.some((o) => o.startsWith('http://'))) problemas.push('CORS_ORIGENS: use endereços https://');
  if (e.APP_URL && !e.APP_URL.startsWith('https://')) problemas.push('APP_URL: use um endereço https://');
  if (e.PJF_ENDERECO && !e.PJF_ENDERECO.startsWith('https://')) problemas.push('PJF_ENDERECO: use um endereço https://');
  return problemas;
}

/** Lê e valida as variáveis de ambiente. Termina o processo se faltar alguma ou se forem inseguras em produção. */
export function lerAmbiente(env = process.env) {
  const r = esquema.safeParse(env);
  if (!r.success) {
    console.error('Configuração inválida:', r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
    process.exit(1);
  }
  const e = r.data;
  const problemas = problemasProducao(e);
  if (problemas.length) {
    console.error('Configuração insegura para produção:', problemas.join('; '));
    process.exit(1);
  }
  return {
    producao: e.NODE_ENV === 'production',
    porta: e.PORT,
    databaseUrl: e.DATABASE_URL,
    poolMax: e.BD_POOL_MAX,
    jwt: { segredo: e.JWT_SECRET, expira: e.JWT_EXPIRA },
    // Só origens (esquema + domínio + porta), sem caminho
    corsOrigens: e.CORS_ORIGENS.split(',').map((o) => o.trim().replace(/\/+$/, '')).filter(Boolean),
    email: { chave: e.RESEND_API_KEY || null, remetente: e.EMAIL_REMETENTE },
    facturacao: e.PJF_ENDERECO ? { endereco: e.PJF_ENDERECO, programa: e.PJF_PROGRAMA, privada: e.PJF_PRIVADA, avisosPublica: e.PJF_AVISOS_PUBLICA } : null,
    urlApp: (e.APP_URL ?? e.CORS_ORIGENS.split(',')[0].trim()).replace(/\/+$/, ''),
    // Tentativas falhadas por IP em 15 min, somando login, activação e recuperação. Muitas famílias e escolas
    // saem para a Internet pelo mesmo IP (rede da escola, rede móvel): o bloqueio fino é por conta,
    // ao fim de 10 falhas com o mesmo email, telemóvel ou n.º de processo (aplicacao/tentativas e dominio/autenticacao/BloqueioEntrada.js).
    limiteLogin: 20,
    // Pedidos de acesso ao portal (públicos): por IP e por hora
    limitePedidos: 10,
    // Todos os pedidos: por sessão (ou por IP sem login), folgado para o envio da fila do modo sem internet
    limiteGeral: { limite: 600, janelaMs: 5 * 60 * 1000 },
    // PDFs e importações: por utilizador
    limiteCaros: { limite: 60, janelaMs: 10 * 60 * 1000 },
  };
}
