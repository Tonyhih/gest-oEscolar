// Palavras-passe que um atacante tenta primeiro: recusadas mesmo com 8 ou mais caracteres.
// A mesma regra está no front-end (web/src/util/palavraPasse.js), para avisar antes de enviar.

const COMUNS = new Set([
  'password', 'passw0rd', 'palavrapasse', 'senha', 'qwerty', 'qwertyuiop', 'azerty', 'asdfghjkl', 'iloveyou', 'admin',
  'administrador', 'welcome', 'bemvindo', 'angola', 'luanda', 'escola', 'pjschool', 'professor', 'aluno', 'director',
  'secretaria', 'encarregado', 'benfica', 'petro', 'futebol', 'jesus', 'deusefiel', 'teamo', 'amor',
]);

/** Devolve o motivo da recusa, ou null se a palavra-passe servir. */
export function problemaPalavraPasse(p) {
  if (typeof p !== 'string' || p.length < 8) return 'Use pelo menos 8 caracteres.';
  // O bcrypt só compara os primeiros 72 bytes: o que vem a seguir não protegeria nada (as letras com acento contam 2)
  if (new TextEncoder().encode(p).length > 72) return 'Use no máximo 72 caracteres.';
  const s = p.toLowerCase();
  if (new Set(s).size < 4) return 'Use pelo menos 4 caracteres diferentes.';
  const passos = [...s].slice(1).map((c, i) => c.charCodeAt(0) - s.charCodeAt(i));
  if (passos.every((d) => d === 1) || passos.every((d) => d === -1)) return 'Não use sequências como 12345678 ou abcdefgh.';
  // A palavra sem os números e símbolos do fim e do princípio: «Angola2026!», «123senha»
  const base = s.replace(/^[^a-z]+|[^a-z]+$/g, '');
  if (COMUNS.has(s) || COMUNS.has(base) || /^(\d{2,4})\1+$/.test(s)) return 'Essa palavra-passe é das primeiras que um atacante tenta. Escolha outra.';
  return null;
}
