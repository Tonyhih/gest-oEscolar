import { z } from 'zod';

const esquema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL em falta'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET tem de ter pelo menos 32 caracteres'),
  JWT_EXPIRA: z.string().default('7d'),
  CORS_ORIGENS: z.string().default('http://localhost:5173'),
});

/** Lê e valida as variáveis de ambiente. Termina o processo se faltar alguma. */
export function lerAmbiente(env = process.env) {
  const r = esquema.safeParse(env);
  if (!r.success) {
    console.error('Configuração inválida:', r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
    process.exit(1);
  }
  const e = r.data;
  return {
    producao: e.NODE_ENV === 'production',
    porta: e.PORT,
    databaseUrl: e.DATABASE_URL,
    jwt: { segredo: e.JWT_SECRET, expira: e.JWT_EXPIRA },
    // Só origens (esquema + domínio + porta), sem caminho
    corsOrigens: e.CORS_ORIGENS.split(',').map((o) => o.trim().replace(/\/+$/, '')).filter(Boolean),
    // Tentativas falhadas por IP em 15 min, somando login, activação e recuperação. Muitas famílias e escolas
    // saem para a Internet pelo mesmo IP (rede da escola, rede móvel): o bloqueio fino é por conta,
    // ao fim de 10 falhas com o mesmo email, telemóvel ou n.º de processo (services/tentativas.js).
    limiteLogin: 20,
    // Pedidos de acesso ao portal (públicos): por IP e por hora
    limitePedidos: 10,
  };
}
