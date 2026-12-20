// Motivo das alterações às notas com o trimestre fechado ou publicado (director): escreve-se uma vez por
// sessão do separador e serve para todas as grelhas seguintes. Cada gravação continua a ir para a
// auditoria com este motivo. Sai da memória ao terminar a sessão.

const CHAVE = 'gestao-escolar.motivo-notas';
export const MINIMO_MOTIVO = 10;

/** Motivos mais comuns, para escolher em vez de escrever (todos com 10 caracteres ou mais). */
export const MOTIVOS_COMUNS = ['Erro de transcrição da pauta', 'Decisão de recurso', 'Nota que estava em falta'];

const armazem = () => { try { return globalThis.sessionStorage ?? null; } catch { return null; } };

export function lerMotivo(a = armazem()) {
  try { return a?.getItem(CHAVE) ?? ''; } catch { return ''; }
}

export function guardarMotivo(texto, a = armazem()) {
  try {
    const t = String(texto ?? '');
    if (t.trim()) a?.setItem(CHAVE, t); else a?.removeItem(CHAVE);
  } catch { /* sem armazenamento */ }
}

export const apagarMotivo = (a = armazem()) => guardarMotivo('', a);

export const motivoValido = (texto) => String(texto ?? '').trim().length >= MINIMO_MOTIVO;
