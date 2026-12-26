import { z } from 'zod';
import { data, texto } from './comum.js';
import { DadosFiscais } from '../dominio/facturacao/index.js';

// Como nos outros esquemas, os campos desconhecidos descartam-se: «ambiente» ou «escolaId» enviados pelo cliente
// nunca chegam aos casos de uso. A forma do NIF confirma-a o domínio (Nif).

const opcional = (esquema) => z.union([z.literal(''), esquema]).nullish();

export const dadosFiscais = z.object({
  nif: texto(1, 30), nomeFiscal: texto(3, 200), moradaFiscal: texto(5, 300),
  regimeIva: z.enum(DadosFiscais.REGIMES, 'Escolha o regime de IVA.'),
  codigoActividade: opcional(z.string().trim().regex(/^\d{4,5}$/, 'O código de actividade tem 4 ou 5 algarismos.')),
  adesaoAgtEm: opcional(data),
  modo: z.enum(DadosFiscais.MODOS).default('factura_recibo'),
});

const codigoAgt = opcional(z.string().trim().regex(/^[A-Za-z0-9._/-]{1,20}$/, 'Código inválido: até 20 letras e algarismos, sem espaços.'));
export const estabelecimento = z.object({ nome: texto(2, 120), morada: texto(5, 300), codigoAgt });
export const actualizarEstabelecimento = z.object({
  nome: texto(2, 120).optional(), morada: texto(5, 300).optional(), codigoAgt, activo: z.boolean().optional(),
}).refine((d) => Object.values(d).some((v) => v !== undefined), 'Indique o que muda.');

/** O interruptor do módulo numa escola (só a plataforma). */
export const interruptor = z.object({ ligada: z.boolean() }).strict();
