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
 * Palavra-passe gerada pelo sistema (contas da escola, geridas pelo director, e encarregado sem telemóvel):
 * 8 letras maiúsculas e algarismos em 2 grupos («K7PQ-4XZM»), no formato e alfabeto dos códigos (sem I, O,
 * 0 e 1). Só maiúsculas porque é copiada à mão do papel, onde «s» e «S», «x» e «X» se confundem; à entrada
 * aceita minúsculas, espaços e a falta do hífen (codigoProvisorio). 40 bits de aleatoriedade: chegam porque
 * o bcrypt (custo 12) e o bloqueio ao fim de 10 tentativas por identificador tornam inviável adivinhá-la.
 */
export function gerarSenha() {
  for (;;) {
    // 32 símbolos: 256 é múltiplo de 32, por isso o módulo não tem viés
    const s = CodigoAcesso.deBytes(randomBytes(8), 2);
    if (/[A-Z]/.test(s) && /\d/.test(s) && !problemaPalavraPasse(s)) return s;
  }
}

/**
 * O que a pessoa escreveu, na forma com que uma palavra-passe gerada antes foi gravada (só se compara com as
 * contas de palavra-passe gerada ou provisória; as de 2 grupos lê-as o codigoProvisorio). De 3 grupos:
 * «k7pq 4xzm 9trb» passa a «K7PQ-4XZM-9TRB». De 10 letras com maiúsculas e minúsculas: só tira os espaços,
 * que vêm ao copiar do WhatsApp ou do PDF.
 * Devolve null se não houver nada a mudar.
 */
export function senhaGerada(texto) {
  const t = String(texto ?? '');
  const semEspacos = t.replace(/\s+/g, '');
  const limpo = CodigoAcesso.limpar(semEspacos);
  const forma = /^[A-Za-z0-9-]+$/.test(semEspacos) && limpo.length === 12 && [...limpo].every((c) => CodigoAcesso.ALFABETO.includes(c))
    ? `${limpo.slice(0, 4)}-${limpo.slice(4, 8)}-${limpo.slice(8)}` : semEspacos;
  return forma && forma !== t ? forma : null;
}

/**
 * Código das credenciais do aluno e do encarregado (oito letras e algarismos, «QBM4-WFQZ»), que serve de
 * palavra-passe provisória: devolve-o na forma com que foi gravado, em maiúsculas e com o hífen, para a
 * pessoa poder escrevê-lo em minúsculas ou sem o hífen. Devolve null se o texto não tiver esse formato.
 */
export const codigoProvisorio = (texto) => CodigoAcesso.comoPalavraPasseProvisoria(texto);
