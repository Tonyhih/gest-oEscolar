import { normalizarTelefone } from '../partilhado/telefone.js';

/**
 * Acompanhamento pedagógico da escola (Fase 3, domínio): num trimestre, o lançamento de notas de cada turma e
 * disciplina, o aproveitamento por classe e disciplina e os alunos em risco de todas as turmas. Responsabilidade
 * única: os cálculos, sobre os dados já lidos; quem lê é o repositório.
 */
const TURNOS = { manha: 'Manhã', tarde: 'Tarde', noite: 'Noite' };
const umaCasa = (x) => Math.round(x * 10) / 10;
export const pct = (parte, total) => (total ? Math.round((100 * parte) / total) : null);

/** O trimestre em curso pela data; fora das datas, o último aberto; senão, o último que já começou; senão o 1.º. */
export function trimestreCorrente(trimestres, dia) {
  return (trimestres.find((t) => t.inicio <= dia && dia <= t.fim)
    ?? trimestres.filter((t) => t.aberto).at(-1)
    ?? trimestres.filter((t) => t.inicio <= dia).at(-1)
    ?? trimestres[0])?.numero ?? 1;
}

/** Dias inteiros de `dia` até ao fim do trimestre (negativo depois do fim). */
export const diasAte = (fim, dia) => Math.round((Date.parse(fim) - Date.parse(dia)) / 86400000);

/** Agregados de uma lista de MT: avaliados, positivas, % de positivas e média. */
export function agregado(mts, minima) {
  const positivas = mts.filter((v) => v >= minima).length;
  return {
    avaliados: mts.length, positivas, percentagem: pct(positivas, mts.length),
    media: mts.length ? umaCasa(mts.reduce((s, v) => s + v, 0) / mts.length) : null,
  };
}

export const Acompanhamento = {
  /** Cada turma com a designação («10.ª A – CFB – Manhã») e as regras de transição da classe. */
  prepararTurmas(turmas) {
    for (const t of turmas) {
      t.designacao = [`${t.classeCodigo === 'INI' ? 'Iniciação' : `${t.classeCodigo}.ª`} ${t.nome}`, t.cursoSigla, TURNOS[t.turno]]
        .filter(Boolean).join(' – ');
      t.regras = {
        notaMinimaAprovacao: Number(t.notaMinimaAprovacao), minimoNegativa: Number(t.minimoNegativa),
        maxNegativas: t.maxNegativas, classeDeExame: t.classeDeExame,
      };
    }
    return turmas;
  },

  /** Lançamento: cada disciplina do plano de cada turma, com o professor e quantos alunos já têm MT. */
  lancamento(numericas, celulas, trimestre, dia) {
    const linhas = [];
    for (const t of numericas) {
      for (const c of celulas.filter((x) => x.turmaId === t.id)) {
        linhas.push({
          turma: { id: t.id, designacao: t.designacao }, classe: t.classeCodigo,
          disciplina: { id: c.id, sigla: c.sigla, nome: c.nome },
          professor: c.professor
            ? { utilizador: c.professorUtilizador, nome: c.professor, telefone: c.professorTelefone, telefoneNormalizado: c.professorTelefone ? normalizarTelefone(c.professorTelefone) : null }
            : null,
          alunos: t.alunos, comMedia: Math.min(c.comMedia, t.alunos), emFalta: Math.max(0, t.alunos - c.comMedia), publicado: t.publicado,
        });
      }
    }
    const totalAlunos = linhas.reduce((s, l) => s + l.alunos, 0);
    const totalComMedia = linhas.reduce((s, l) => s + l.comMedia, 0);
    return {
      prazo: trimestre?.fim ?? null, aberto: trimestre?.aberto ?? false, diasParaFechar: trimestre ? diasAte(trimestre.fim, dia) : null,
      percentagem: pct(totalComMedia, totalAlunos), emFalta: totalAlunos - totalComMedia,
      disciplinasEmAtraso: linhas.filter((l) => l.emFalta > 0 && !l.publicado).length,
      turmasPublicadas: numericas.filter((t) => t.publicado).length, turmas: numericas.length,
      linhas,
    };
  },

  /** Aproveitamento por classe e, dentro de cada classe, por disciplina; as cinco disciplinas mais fracas; a escola. */
  aproveitamento(numericas, mts, porId) {
    const classes = [];
    for (const t of numericas) {
      let k = classes.find((x) => x.codigo === t.classeCodigo);
      if (!k) {
        k = { codigo: t.classeCodigo, designacao: t.classe, minima: t.regras.notaMinimaAprovacao, turmas: [] };
        classes.push(k);
      }
      k.turmas.push(t.id);
    }
    const porClasse = classes.map((k) => {
      const daClasse = mts.filter((r) => k.turmas.includes(r.turmaId));
      const disciplinas = new Map();
      for (const r of daClasse) {
        if (!disciplinas.has(r.disciplinaId)) disciplinas.set(r.disciplinaId, { id: r.disciplinaId, sigla: r.sigla, nome: r.nome, mts: [] });
        disciplinas.get(r.disciplinaId).mts.push(r.mt);
      }
      return {
        codigo: k.codigo, designacao: k.designacao, notaMinimaAprovacao: k.minima, turmas: k.turmas.length,
        ...agregado(daClasse.map((r) => r.mt), k.minima),
        disciplinas: [...disciplinas.values()].map(({ mts: v, ...d }) => ({ ...d, ...agregado(v, k.minima) }))
          .sort((a, b) => a.sigla.localeCompare(b.sigla, 'pt')),
      };
    });
    // As disciplinas com menos positivas (só com alunos avaliados), para a reunião pedagógica
    const maisFracas = porClasse
      .flatMap((k) => k.disciplinas.map((d) => ({ classe: k.designacao, ...d })))
      .filter((d) => d.avaliados > 0 && d.percentagem < 100)
      .sort((a, b) => a.percentagem - b.percentagem || (a.media ?? 0) - (b.media ?? 0))
      .slice(0, 5);
    const todas = mts.map((r) => ({ v: r.mt, minima: porId.get(r.turmaId).regras.notaMinimaAprovacao }));
    const positivas = todas.filter((x) => x.v >= x.minima).length;
    return {
      escola: { avaliados: todas.length, positivas, percentagem: pct(positivas, todas.length) },
      classes: porClasse, maisFracas,
    };
  },

  /**
   * Alunos em risco: as regras do director de turma (RN13–RN17) às MT do trimestre, e as faltas. É um alerta,
   * não uma decisão. `motivosDeRisco(regras, mts, faltas, limite)` dá os motivos de um aluno.
   */
  emRisco({ alunos, porId, mts, chaves, faltas, limiteFaltas }, motivosDeRisco) {
    const mtsPorMatricula = new Map();
    for (const r of mts) {
      if (!mtsPorMatricula.has(r.matriculaId)) mtsPorMatricula.set(r.matriculaId, []);
      mtsPorMatricula.get(r.matriculaId).push({ sigla: r.sigla, chave: chaves.has(`${r.turmaId}:${r.disciplinaId}`), mt: r.mt });
    }
    const faltasPorMatricula = new Map();
    for (const f of faltas) {
      if (!faltasPorMatricula.has(f.matricula)) faltasPorMatricula.set(f.matricula, []);
      faltasPorMatricula.get(f.matricula).push(f);
    }
    return alunos.map((a) => {
      const t = porId.get(a.turmaId);
      const motivos = motivosDeRisco(t.regras, mtsPorMatricula.get(a.matricula) ?? [], faltasPorMatricula.get(a.matricula) ?? [], limiteFaltas);
      return { aluno: { id: a.id, nome: a.nome, numeroProcesso: a.numeroProcesso }, turma: { id: t.id, designacao: t.designacao }, classe: t.classeCodigo, ordem: t.ordem, motivos };
    }).filter((r) => r.motivos.length)
      .sort((a, b) => a.ordem - b.ordem || a.turma.designacao.localeCompare(b.turma.designacao, 'pt') || a.aluno.nome.localeCompare(b.aluno.nome, 'pt'))
      .map(({ ordem, ...r }) => r);
  },

  /** Sem ano lectivo activo: tudo vazio. */
  semAno() { return { anoLectivo: null, trimestres: [], trimestre: null, lancamento: null, aproveitamento: null, emRisco: [] }; },
};
