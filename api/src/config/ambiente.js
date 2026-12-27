import { z } from 'zod';
import { CofreFechado } from '../infra/facturacao/CofreFechado.js';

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
  // Endereço do front-end usado nas ligações dos emails (por omissão, a primeira origem de CORS_ORIGENS)
  APP_URL: z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.string().trim().url().optional()),
  // Facturação electrónica: a chave PÚBLICA do cofre onde ficam as chaves das escolas (docs/04-backend.md), numa linha de
  // base64. Sem ela, a API não aceita chaves. A privada é só do enviador
  FACTURACAO_COFRE_PUBLICA: z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.string().trim().optional()),
  // O nome e o número com que a AGT validou o programa: vão no rodapé das facturas. Não são segredo. Só fazem falta em produção
  FACTURACAO_PROGRAMA_NOME: z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.string().trim().optional()),
  FACTURACAO_PROGRAMA_VALIDACAO: z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.string().trim().optional()),
});

/** Os segredos do enviador (o processo que assina e envia as facturas): neste processo, que atende a internet, não podem estar. */
const SO_DO_ENVIADOR = ['FACTURACAO_COFRE_PRIVADA', 'FACTURACAO_PROGRAMA_PRIVADA'];

/** O que está mal na configuração da facturação, em qualquer ambiente. Nunca inclui os valores. */
export function problemasFacturacao(e, env = {}) {
  const problemas = SO_DO_ENVIADOR.filter((n) => env[n]?.trim()).map((n) => `${n}: é só do enviador e não pode estar no ambiente da API`);
  if (e.FACTURACAO_COFRE_PUBLICA) {
    try { CofreFechado.daConfiguracao(e.FACTURACAO_COFRE_PUBLICA); } catch (erro) { problemas.push(`FACTURACAO_COFRE_PUBLICA: ${erro.message}`); }
  }
  if (Boolean(e.FACTURACAO_PROGRAMA_NOME) !== Boolean(e.FACTURACAO_PROGRAMA_VALIDACAO)) {
    problemas.push('FACTURACAO_PROGRAMA_NOME e FACTURACAO_PROGRAMA_VALIDACAO: ou estão as duas ou nenhuma');
  }
  return problemas;
}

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
  const daFacturacao = problemasFacturacao(e, env);
  if (daFacturacao.length) {
    console.error('Configuração insegura da facturação:', daFacturacao.join('; '));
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
    urlApp: (e.APP_URL ?? e.CORS_ORIGENS.split(',')[0].trim()).replace(/\/+$/, ''),
    facturacao: { cofrePublico: e.FACTURACAO_COFRE_PUBLICA ?? null,
      programa: e.FACTURACAO_PROGRAMA_NOME ? { nome: e.FACTURACAO_PROGRAMA_NOME, validacao: e.FACTURACAO_PROGRAMA_VALIDACAO } : null },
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
