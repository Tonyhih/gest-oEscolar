// Notas por gravar guardadas NESTE aparelho (localStorage), para não se perderem com a rede fraca,
// ao fechar a página ou se a bateria acabar. Guarda-se só o que o professor alterou: o id da matrícula
// e os valores (sem nomes de alunos). Cada utilizador tem os seus rascunhos; apagam-se ao gravar no
// servidor ou ao fim de 30 dias.

import { lerNota } from '@/util/formatar.js';

const PREFIXO = 'pjschool.notas.v1.';
const VALIDADE = 30 * 24 * 60 * 60 * 1000;

/** Chave de um rascunho: utilizador, turma, disciplina e trimestre. */
export const chaveRascunho = (utilizador, turma, disciplina, trimestre) =>
  `${PREFIXO}${utilizador}.${turma}.${disciplina}.${trimestre}`;

function lerBruto(chave) {
  try {
    const r = JSON.parse(localStorage.getItem(chave));
    if (!r || typeof r !== 'object' || !r.linhas) return null;
    if (Date.now() - (r.guardadoEm ?? 0) > VALIDADE) { localStorage.removeItem(chave); return null; }
    return r;
  } catch {
    return null;
  }
}

/** O rascunho guardado (ou null). */
export const lerRascunho = (chave) => lerBruto(chave);

/**
 * Guarda as linhas alteradas: { [matricula]: { original, ed } }. Sem linhas, apaga o rascunho.
 * `rotulo` (turma, disciplina, trimestre) serve para lembrar o professor no Início.
 * Devolve false se o aparelho não deixar guardar (por exemplo, sem espaço).
 */
export function guardarRascunho(chave, linhas, rotulo) {
  try {
    if (!Object.keys(linhas).length) { localStorage.removeItem(chave); return true; }
    localStorage.setItem(chave, JSON.stringify({ guardadoEm: Date.now(), rotulo, linhas }));
    return true;
  } catch {
    return false;
  }
}

export function apagarRascunho(chave) {
  try { localStorage.removeItem(chave); } catch { /* sem acesso ao armazenamento */ }
}

/** Rascunhos por enviar de um utilizador, do mais recente para o mais antigo. */
export function rascunhosDe(utilizador) {
  const lista = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const chave = localStorage.key(i);
      if (!chave?.startsWith(`${PREFIXO}${utilizador}.`)) continue;
      const r = lerBruto(chave);
      if (r) lista.push({ chave, ...r, alunos: Object.keys(r.linhas).length });
    }
  } catch { /* sem acesso ao armazenamento */ }
  return lista.sort((a, b) => b.guardadoEm - a.guardadoEm);
}

/**
 * Junta o rascunho às linhas vindas do servidor. Uma linha só é reposta se, no servidor, continuar
 * igual ao que estava quando o rascunho foi feito (senão foi alterada noutro aparelho e fica a do servidor).
 * @returns {{ repostas: number, ignoradas: number }}
 */
export function aplicarRascunho(rascunho, linhas) {
  let repostas = 0;
  let ignoradas = 0;
  const porMatricula = new Map(linhas.map((l) => [l.matricula, l]));
  for (const [matricula, r] of Object.entries(rascunho?.linhas ?? {})) {
    const l = porMatricula.get(matricula);
    if (!l || !Array.isArray(r.ed) || r.ed.length !== l.ed.length) { ignoradas += 1; continue; }
    // Já está gravado no servidor (por exemplo, gravou-se mesmo antes de a página fechar)
    if (mesmasNotas(l.original.split('|'), r.ed)) continue;
    if (mesmasNotas(l.original.split('|'), String(r.original ?? '').split('|'))) {
      l.ed = r.ed.map((v) => String(v ?? ''));
      repostas += 1;
    } else {
      ignoradas += 1;
    }
  }
  return { repostas, ignoradas };
}

/** Compara duas listas de notas em texto pelo valor ("12,5" = "12.5"; vazio = vazio). */
function mesmasNotas(a, b) {
  return a.length === b.length && a.every((v, i) => {
    const x = lerNota(v);
    const y = lerNota(b[i]);
    return x === y || (Number.isNaN(x) && Number.isNaN(y) && String(v).trim() === String(b[i]).trim());
  });
}

/**
 * Texto colado (de uma folha de cálculo ou de uma lista): linhas → alunos seguintes, tabulações → colunas seguintes.
 * Devolve uma matriz de valores, ou null se for um só valor (aí o campo trata o colar normalmente).
 */
export function lerColagem(texto) {
  const linhas = String(texto ?? '').replace(/\r/g, '').split('\n');
  while (linhas.length && linhas.at(-1).trim() === '') linhas.pop();
  const matriz = linhas.map((l) => l.split('\t').map((v) => v.trim()));
  if (matriz.length <= 1 && (matriz[0]?.length ?? 0) <= 1) return null;
  return matriz;
}
