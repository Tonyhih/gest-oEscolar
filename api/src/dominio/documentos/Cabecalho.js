/**
 * Cabeçalho comum dos documentos (Fase 3, domínio): a escola (pública ou privada), a turma e o turno como aparecem
 * nos PDF. Responsabilidade única: só a forma; quem lê é o repositório.
 */
const TURNOS = { manha: 'Manhã', tarde: 'Tarde', noite: 'Noite' };

export const Cabecalho = {
  /** A escola com a indicação de ser privada (tudo o que não é pública). */
  escola(e) { return { ...e, privada: e.natureza !== 'publica' }; },

  /** «10.ª A – CFB»: a designação curta e, havendo, a sigla do curso. */
  turma(t) { return t.designacao_curta + (t.curso_sigla ? ` – ${t.curso_sigla}` : ''); },

  turno(t) { return TURNOS[t.turno]; },
};
