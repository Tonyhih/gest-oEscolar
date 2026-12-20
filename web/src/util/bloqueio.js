// Bloqueio do aparelho: a sessão fica guardada (para abrir sem internet), mas para usar a aplicação é
// preciso o PIN de 6 algarismos ou a impressão digital/rosto ao abrir e depois de 5 minutos sem uso.
// Os PIN de 8 algarismos (escolhidos enquanto o PIN teve 8, a 20 dez 2026) ainda desbloqueiam uma vez:
// logo a seguir pede-se um PIN novo de 6.
//
// É um bloqueio do ecrã neste aparelho, não uma palavra-passe: protege de quem pega no telemóvel ou no
// computador desbloqueado. O PIN nunca sai do aparelho e não fica guardado: guarda-se só um verificador
// (PBKDF2-SHA256 com sal). Ao fim de 5 PIN errados a sessão termina e é preciso a palavra-passe.

export const MINUTOS_SEM_USO = 5;
export const SEM_USO_MS = MINUTOS_SEM_USO * 60 * 1000;
export const TENTATIVAS = 5;
const ITERACOES = 150_000;
const CHAVE = (uid) => `pjschool.bloqueio.${uid}`;
const ACTIVIDADE = 'pjschool.actividade';

const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const deB64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

function ler(uid) {
  try { return JSON.parse(localStorage.getItem(CHAVE(uid))); } catch { return null; }
}
function gravar(uid, dados) {
  try { localStorage.setItem(CHAVE(uid), JSON.stringify(dados)); } catch { /* sem armazenamento */ }
}

/** Algarismos do PIN em todo o sistema. */
export const PIN_TAMANHO = 6;
// Os PIN gravados sem «tamanho» são de 6 (antes de o PIN ter passado por 8)
const SEM_TAMANHO = 6;
export const PIN_VALIDO = new RegExp(`^\\d{${PIN_TAMANHO}}$`);
export const MENSAGEM_PIN = `O PIN tem ${PIN_TAMANHO} algarismos.`;

/** PIN fácil de adivinhar: todos iguais (111111) ou seguidos (123456, 654321). */
export function pinFraco(pin) {
  if (/^(\d)\1+$/.test(pin)) return true;
  const d = [...pin].map(Number);
  const passos = d.slice(1).map((x, i) => x - d[i]);
  return passos.every((p) => p === 1) || passos.every((p) => p === -1);
}

async function derivar(pin, sal) {
  const chave = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: ITERACOES }, chave, 256);
}

/** Compara em tempo constante (o verificador não se revela byte a byte). */
function iguais(a, b) {
  if (a.length !== b.length) return false;
  let dif = 0;
  for (let i = 0; i < a.length; i += 1) dif |= a[i] ^ b[i];
  return dif === 0;
}

export const temPin = (uid) => Boolean(uid && ler(uid)?.verificador);
/** Algarismos do PIN guardado neste aparelho (os gravados antes de haver «tamanho» são de 6). */
export const tamanhoPin = (uid) => (ler(uid)?.tamanho ?? SEM_TAMANHO);
/** O PIN deste aparelho tem outro tamanho (os de 8): depois de desbloquear, pede-se um novo de 6. */
export const pinAntigo = (uid) => temPin(uid) && tamanhoPin(uid) !== PIN_TAMANHO;
export const temDigital = (uid) => Boolean(uid && ler(uid)?.digital);
export const tentativasRestantes = (uid) => TENTATIVAS - (ler(uid)?.erradas ?? 0);

/** Define (ou muda) o PIN deste utilizador neste aparelho. Mantém a digital, se estiver ligada. */
export async function definirPin(uid, pin) {
  if (!PIN_VALIDO.test(pin)) throw new Error(MENSAGEM_PIN);
  if (pinFraco(pin)) throw new Error('Esse PIN é fácil de adivinhar. Evite algarismos iguais ou seguidos.');
  const sal = crypto.getRandomValues(new Uint8Array(16));
  const verificador = await derivar(pin, sal);
  gravar(uid, { ...ler(uid), sal: b64(sal), verificador: b64(verificador), tamanho: PIN_TAMANHO, erradas: 0 });
}

/**
 * @returns {Promise<{ ok: boolean, restantes: number }>} restantes = 0: esgotou as tentativas (a sessão termina)
 */
export async function verificarPin(uid, pin) {
  const g = ler(uid);
  if (!g?.verificador) return { ok: false, restantes: 0 };
  const formato = new RegExp(`^\\d{${g.tamanho ?? SEM_TAMANHO}}$`);
  const ok = formato.test(pin) && iguais(new Uint8Array(await derivar(pin, deB64(g.sal))), deB64(g.verificador));
  const erradas = ok ? 0 : (g.erradas ?? 0) + 1;
  gravar(uid, { ...g, erradas });
  return { ok, restantes: Math.max(TENTATIVAS - erradas, 0) };
}

/** Apaga o PIN e a digital deste utilizador neste aparelho («Sair», PIN esquecido ou tentativas esgotadas). */
export function apagarBloqueio(uid) {
  try { localStorage.removeItem(CHAVE(uid)); } catch { /* sem armazenamento */ }
}

// ------------------------------------------------------------------------------------------ Tempo sem uso

export function marcarActividade(agora = Date.now()) {
  try { localStorage.setItem(ACTIVIDADE, String(agora)); } catch { /* sem armazenamento */ }
}

export function ultimaActividade() {
  try { return Number(localStorage.getItem(ACTIVIDADE)) || 0; } catch { return 0; }
}

/** Passaram mais de 5 minutos desde a última vez que a aplicação foi usada (ou nunca foi). */
export const semUsoHaMuito = (agora = Date.now()) => agora - ultimaActividade() > SEM_USO_MS;

// ------------------------------------------------------------------- Impressão digital ou rosto (WebAuthn)

/** O aparelho tem leitor de digital, rosto ou o bloqueio do próprio sistema para confirmar a pessoa. */
export async function digitalDisponivel() {
  try {
    return Boolean(window.PublicKeyCredential
      && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
  } catch { return false; }
}

/** Liga a digital/rosto: cria uma credencial do aparelho para este site e este utilizador. */
export async function ligarDigital(uid, nome) {
  const cred = await navigator.credentials.create({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rp: { name: 'PJschool' },
      user: { id: new TextEncoder().encode(uid), name: nome, displayName: nome },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      attestation: 'none',
      timeout: 60_000,
    },
  });
  gravar(uid, { ...ler(uid), digital: b64(cred.rawId) });
}

export function desligarDigital(uid) {
  const g = ler(uid);
  if (g) { delete g.digital; gravar(uid, g); }
}

/** Pede a digital/rosto. Verdadeiro só se o aparelho confirmou a pessoa (indicador UV dos dados do autenticador). */
export async function verificarDigital(uid) {
  const g = ler(uid);
  if (!g?.digital) return false;
  const r = await navigator.credentials.get({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      allowCredentials: [{ type: 'public-key', id: deB64(g.digital) }],
      userVerification: 'required',
      timeout: 60_000,
    },
  });
  const dados = new Uint8Array(r?.response?.authenticatorData ?? new ArrayBuffer(0));
  const ok = dados.length > 32 && (dados[32] & 0x04) !== 0; // bit UV: a pessoa foi verificada
  if (ok) gravar(uid, { ...g, erradas: 0 });
  return ok;
}
