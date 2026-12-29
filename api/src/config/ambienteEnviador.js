import { z } from 'zod';
import { ProgramaFiscal } from '../dominio/facturacao/index.js';
import { ChavePrivada } from '../infra/facturacao/ChavePrivada.js';
import { CofreAberto } from '../infra/facturacao/CofreAberto.js';

const esquema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().min(1),
  // A chave privada do cofre das chaves das escolas (RSA), numa linha de base64
  FACTURACAO_COFRE_PRIVADA: z.string().trim().min(1),
  // A chave privada do produtor, com que se assina a identificação do programa
  FACTURACAO_PROGRAMA_PRIVADA: z.string().trim().min(1),
  // O nome e o número de validação com que o programa está registado na AGT
  FACTURACAO_PROGRAMA_NOME: z.string().trim().min(1),
  FACTURACAO_PROGRAMA_VALIDACAO: z.string().trim().min(1),
  // Quanto descansa quando não há nada para fazer
  ENVIADOR_PAUSA_MS: z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.coerce.number().int().min(100).max(60000).default(500)),
});

/**
 * A configuração do enviador. Falha com a lista do que falta ou não serve, sem nunca repetir os valores: dois deles são
 * chaves privadas.
 * @param {Record<string, string|undefined>} env
 */
export function lerAmbienteEnviador(env = process.env) {
  const r = esquema.safeParse(env);
  if (!r.success) throw new TypeError(`Configuração do enviador incompleta: ${[...new Set(r.error.issues.map((i) => i.path.join('.')))].join(', ')}`);
  const e = r.data;
  return {
    producao: e.NODE_ENV === 'production',
    databaseUrl: e.DATABASE_URL,
    pausa: e.ENVIADOR_PAUSA_MS,
    cofre: abrir('FACTURACAO_COFRE_PRIVADA', () => CofreAberto.daConfiguracao(e.FACTURACAO_COFRE_PRIVADA)),
    chaveDoPrograma: abrir('FACTURACAO_PROGRAMA_PRIVADA', () => ChavePrivada.ler(e.FACTURACAO_PROGRAMA_PRIVADA)),
    programa: new ProgramaFiscal({ nome: e.FACTURACAO_PROGRAMA_NOME, validacao: e.FACTURACAO_PROGRAMA_VALIDACAO }),
  };
}

function abrir(nome, fn) {
  try { return fn(); } catch { throw new TypeError(`Configuração do enviador: ${nome} não é uma chave que sirva.`); }
}
