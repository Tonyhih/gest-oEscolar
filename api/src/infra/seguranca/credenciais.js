import bcrypt from 'bcrypt';
import { randomBytes } from 'node:crypto';
import { problemaPalavraPasse } from '../../validacao/palavraPasse.js';
import { CodigoAcesso } from '../../dominio/acessos/CodigoAcesso.js';

/**
 * Palavras-passe e hashes (Fase 3, infra): o bcrypt e a geração aleatória ficam aqui, longe dos casos de uso,
 * que os recebem pelo construtor (inversão de dependências). Responsabilidade única: só criar e comparar segredos.
 */
const CUSTO_BCRYPT = 12;
const ALFABETO = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';

// Hash fictício: quando o email não existe, comparamos na mesma para o tempo de resposta
// não revelar se a conta existe (OWASP A07).
let hashFicticio;
const obterHashFicticio = async () => (hashFicticio ??= await bcrypt.hash('conta-inexistente', CUSTO_BCRYPT));

export const gerarHash = (palavraPasse) => bcrypt.hash(palavraPasse, CUSTO_BCRYPT);

/** A palavra-passe corresponde ao hash gravado? */
export const comparar = (palavraPasse, hash) => bcrypt.compare(palavraPasse, hash);

/** Compara a palavra-passe com um hash fictício (tempo de resposta igual quando a conta não existe). */
export const gastarTempo = async (palavraPasse) => bcrypt.compare(palavraPasse, await obterHashFicticio());

/** Palavra-passe provisória legível (12 caracteres, sem 0/O/1/l). */
export function gerarPalavraPasseProvisoria() {
  return [...randomBytes(12)].map((b) => ALFABETO[b % ALFABETO.length]).join('');
}

/**
 * Palavra-passe gerada pelo sistema para as contas da escola (fixa, gerida pelo director): 10 caracteres
 * sem os que se confundem (0/O, 1/l/I), com maiúsculas, minúsculas e números, e que passa a regra das
 * palavras-passe (sem sequências nem palavras comuns).
 */
export function gerarSenha() {
  for (;;) {
    // 56 símbolos: rejeitamos os bytes ≥ 224 para não haver viés no módulo
    const s = [...randomBytes(24)].filter((b) => b < 224).slice(0, 10).map((b) => ALFABETO[b % 56]).join('');
    if (s.length === 10 && /[a-z]/.test(s) && /[A-Z]/.test(s) && /\d/.test(s) && !problemaPalavraPasse(s)) return s;
  }
}

/**
 * Código das credenciais do aluno e do encarregado (oito letras e algarismos, «QBM4-WFQZ»), que serve de
 * palavra-passe provisória: devolve-o na forma com que foi gravado, em maiúsculas e com o hífen, para a
 * pessoa poder escrevê-lo em minúsculas ou sem o hífen. Devolve null se o texto não tiver esse formato.
 */
export const codigoProvisorio = (texto) => CodigoAcesso.comoPalavraPasseProvisoria(texto);
