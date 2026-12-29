import { z } from 'zod';
import { data, texto, uuid } from './comum.js';
import { DadosFiscais, FiscalidadeRubrica, ImpressaoFiscal, MOTIVO_MAXIMO, RegrasFiscais } from '../dominio/facturacao/index.js';

// Como nos outros esquemas, os campos desconhecidos descartam-se: «ambiente» ou «escolaId» enviados pelo cliente
// nunca chegam aos casos de uso. A forma do NIF confirma-a o domínio (Nif).

const opcional = (esquema) => z.union([z.literal(''), esquema]).nullish();

/** Só o que a escola quiser mudar: o que não vier fica como estava. */
const regras = z.object({
  ...Object.fromEntries(Object.entries(RegrasFiscais.VALORES).map(([nome, valores]) => [nome, z.literal([...valores], 'Escolha uma das opções.').optional()])),
  restauracaoCondicoes: z.array(z.enum(RegrasFiscais.CONDICOES)).max(RegrasFiscais.CONDICOES.length).optional(),
});

export const dadosFiscais = z.object({
  nif: texto(1, 30), nomeFiscal: texto(3, 200), moradaFiscal: texto(5, 300),
  regimeIva: z.enum(DadosFiscais.REGIMES, 'Escolha o regime de IVA.'),
  codigoActividade: opcional(z.string().trim().regex(/^\d{4,5}$/, 'O código de actividade tem 4 ou 5 algarismos.')),
  adesaoAgtEm: opcional(data),
  modo: z.enum(DadosFiscais.MODOS).default('factura_recibo'),
  regras: regras.optional(),
});

const codigoAgt = opcional(z.string().trim().regex(/^[A-Za-z0-9._/-]{1,20}$/, 'Código inválido: até 20 letras e algarismos, sem espaços.'));
export const estabelecimento = z.object({ nome: texto(2, 120), morada: texto(5, 300), codigoAgt });
export const actualizarEstabelecimento = z.object({
  nome: texto(2, 120).optional(), morada: texto(5, 300).optional(), codigoAgt, activo: z.boolean().optional(),
}).refine((d) => Object.values(d).some((v) => v !== undefined), 'Indique o que muda.');

/** O tipo de operação e o IVA de uma ou mais rubricas, gravados de uma vez. */
export const rubricas = z.object({
  rubricas: z.array(z.object({
    id: uuid,
    tipoOperacao: z.enum(FiscalidadeRubrica.TIPOS_OPERACAO, 'Escolha o tipo de operação.'),
    tratamentoIva: z.enum(FiscalidadeRubrica.TRATAMENTOS, 'Escolha o tratamento de IVA.'),
  })).min(1).max(500).refine((l) => new Set(l.map((r) => r.id)).size === l.length, 'A mesma rubrica aparece duas vezes.'),
});

/** A chave privada da escola, colada do portal da AGT. A mensagem nunca repete o que foi enviado. */
export const chave = z.object({
  chave: z.string('Cole a chave privada da escola.').trim().min(1, 'Cole a chave privada da escola.').max(20000, 'É texto a mais para ser uma chave.'),
});

const motivoFiscal = texto(3, MOTIVO_MAXIMO);
/** Uma nota de crédito que devolve parte de uma factura: quanto, com IVA, em cada linha. */
export const notaDeCredito = z.object({
  motivo: motivoFiscal,
  linhas: z.array(z.object({
    ordem: z.number().int().min(1).max(500),
    valor: z.number('Indique o valor a devolver.').positive('O valor a devolver tem de ser maior do que zero.').max(9_999_999_999)
      .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-4, 'O valor tem no máximo duas casas decimais.'),
  })).min(1, 'Escolha pelo menos uma linha.').max(500).refine((l) => new Set(l.map((x) => x.ordem)).size === l.length, 'A mesma linha aparece duas vezes.'),
});

/** O documento no lugar de um rejeitado. nif: o certo, ou null para consumidor final; se não vier, fica o que estava. */
export const substituicao = z.object({ nif: z.union([z.null(), texto(1, 30)]).optional(), motivo: motivoFiscal.optional() });

/** Facturar um pagamento que ficou por facturar: em que estabelecimento foi, se não se disse quando se pagou. */
export const facturarPagamento = z.object({ estabelecimento: uuid.optional() });

/** O que se fez com uma factura que o encarregado recusou na AGT. */
export const recusa = z.object({
  motivo: texto(3, 500), decisao: z.enum(['errada', 'certa'], 'Diga se a factura está certa ou errada.').optional(), prova: texto(3, 500).optional(),
});

/** Em que papel sai a factura. */
export const impressao = z.object({ formato: z.enum(ImpressaoFiscal.FORMATOS, 'Escolha A4 ou talão.').default('a4') });

/** O interruptor do módulo numa escola (só a plataforma). */
export const interruptor = z.object({ ligada: z.boolean() }).strict();
