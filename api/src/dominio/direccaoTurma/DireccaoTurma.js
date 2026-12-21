import { proibido } from '../partilhado/erros.js';
import { formatarNota as fNota } from '../partilhado/nota.js';

/**
 * Painel do director de turma (Fase 3, domínio): o estado do trimestre, quem falta lançar, as faltas, os alunos
 * em risco e o aproveitamento por disciplina. Responsabilidade única: as regras e os cálculos, sobre os dados já
 * lidos; quem lê é o repositório.
 */
const TURNOS = { manha: 'Manhã', tarde: 'Tarde', noite: 'Noite' };

/**
 * Motivos de risco de um aluno no trimestre, com as mesmas regras da transição (RN13–RN17), aplicadas às MT do
 * trimestre: é um alerta, não uma decisão.
 */
export function motivosDeRisco(classe, mts, faltas, limiteFaltas) {
  const motivos = [];
  const negativas = mts.filter((m) => m.mt !== null && m.mt < classe.notaMinimaAprovacao);
  const lista = (xs) => xs.map((x) => x.sigla).join(', ');
  if (classe.classeDeExame) {
    if (negativas.length) {
      motivos.push(`${negativas.length === 1 ? '1 negativa' : `${negativas.length} negativas`} (${lista(negativas)}) numa classe de exame`);
    }
  } else {
    if (negativas.length > classe.maxNegativas) motivos.push(`${negativas.length} negativas (${lista(negativas)})`);
    const baixas = negativas.filter((m) => m.mt <= classe.minimoNegativa);
    if (baixas.length) motivos.push(`Nota igual ou abaixo de ${fNota(classe.minimoNegativa)} (${baixas.map((m) => `${m.sigla} ${fNota(m.mt)}`).join(', ')})`);
    const chave = negativas.filter((m) => m.chave);
    if (chave.length) motivos.push(`Negativa em disciplina-chave (${lista(chave)})`);
  }
  for (const f of faltas.filter((x) => x.injustificadas >= limiteFaltas)) {
    motivos.push(`${f.injustificadas} faltas injustificadas a ${f.sigla}`);
  }
  const vermelhas = faltas.reduce((s, x) => s + x.disciplinares, 0);
  if (vermelhas) motivos.push(vermelhas === 1 ? '1 falta vermelha' : `${vermelhas} faltas vermelhas`);
  return motivos;
}

export const DireccaoTurma = {
  designacao(t) { return [t.designacao_curta, t.curso_sigla, TURNOS[t.turno]].filter(Boolean).join(' – '); },

  tipoAvaliacao(t) { return t.apenas_estagio ? 'estagio' : t.avaliacao_qualitativa ? 'descritiva' : 'numerica'; },

  /** O painel é do director de turma; a direcção pedagógica (e quem não é professor) também o pode abrir. */
  exigirPainel(u, t) {
    if (u.perfil === 'professor' && !t.ehDirectorTurma) throw proibido('Só o director de turma vê o painel desta turma.');
  },

  /** Os contactos são do director de turma, da secretaria e da direcção. */
  exigirContactos(u, t) {
    if (u.perfil === 'professor' && !t.ehDirectorTurma) throw proibido('Só o director de turma vê os contactos dos encarregados.');
  },

  /** As regras de transição da classe da turma. */
  regras(t) {
    return {
      notaMinimaAprovacao: Number(t.nota_minima_aprovacao), minimoNegativa: Number(t.minimo_negativa),
      maxNegativas: t.max_negativas, classeDeExame: t.classe_de_exame,
    };
  },

  estadoDoTrimestre(r) { return r.publicado ? 'publicado' : r.aberto ? 'aberto' : 'fechado'; },

  /** Trimestre em foco: o pedido; senão o primeiro por publicar; senão o 3.º. */
  trimestreEmFoco(trimestres, pedido) {
    if (pedido) return pedido;
    return trimestres.find((t) => t.estado !== 'publicado')?.numero ?? 3;
  },

  /** O lançamento do trimestre (numérico por disciplina, ou descritivo) e se a turma já se pode publicar. */
  lancamento(avaliacao, { alunos, disciplinas, descritivasFeitas, estado }) {
    /** @type {{ alunos: number, emFalta: number, disciplinas: object[], podePublicar?: boolean } | null} */
    let l = null;
    if (avaliacao === 'numerica') {
      const emFalta = disciplinas.reduce((s, d) => s + (alunos - d.comMedia), 0);
      l = { alunos, emFalta, disciplinas: disciplinas.map(({ chave, ...d }) => ({ ...d, chave, alunos, emFalta: alunos - d.comMedia })) };
    } else if (avaliacao === 'descritiva') {
      l = { alunos, emFalta: alunos - descritivasFeitas, disciplinas: [] };
    }
    if (l) l.podePublicar = estado !== 'publicado' && alunos > 0 && l.emFalta === 0;
    return l;
  },

  resumoFaltas(faltasAluno, limite) {
    const soma = (k) => faltasAluno.reduce((s, x) => s + x[k], 0);
    return { porJustificar: soma('injustificadas'), justificadas: soma('justificadas'), disciplinares: soma('disciplinares'), limite };
  },

  /** As MT do trimestre de cada matrícula, com a sigla e se a disciplina é chave (só as disciplinas do plano). */
  mtsPorAluno(linhas, disciplinas, trimestre) {
    const porDisciplina = new Map(disciplinas.map((d) => [d.id, d]));
    const mts = new Map();
    for (const r of linhas.filter((x) => x.trimestre === trimestre)) {
      const d = porDisciplina.get(r.disciplina_id);
      if (!d) continue;
      if (!mts.has(r.matricula_id)) mts.set(r.matricula_id, []);
      mts.get(r.matricula_id).push({ sigla: d.sigla, chave: d.chave, mt: Number(r.mt) });
    }
    return mts;
  },

  /** Aproveitamento de cada disciplina nos três trimestres: avaliados, positivas e média. */
  aproveitamento(disciplinas, linhas, minima) {
    return disciplinas.map((d) => ({
      id: d.id, sigla: d.sigla, nome: d.nome, chave: d.chave,
      trimestres: [1, 2, 3].map((k) => {
        const mts = linhas.filter((r) => r.disciplina_id === d.id && r.trimestre === k).map((r) => Number(r.mt));
        if (!mts.length) return { numero: k, avaliados: 0, positivas: 0, media: null };
        return {
          numero: k, avaliados: mts.length, positivas: mts.filter((v) => v >= minima).length,
          media: Math.round((mts.reduce((s, v) => s + v, 0) / mts.length) * 10) / 10,
        };
      }),
    }));
  },

  emRisco(alunos, classe, mtsAluno, faltasAluno, limite) {
    return alunos.map((a) => ({
      aluno: { id: a.id, nome: a.nome, numeroProcesso: a.numeroProcesso },
      motivos: motivosDeRisco(classe, mtsAluno.get(a.matricula) ?? [], faltasAluno.filter((f) => f.matricula === a.matricula), limite),
    })).filter((r) => r.motivos.length);
  },

  /** As linhas da lista para a reunião de pais: aluno, o primeiro encarregado (com o parentesco) e o telefone. */
  linhasReuniao(alunos) {
    return alunos.map((a) => {
      const e = a.encarregados[0];
      const parentesco = e?.parentesco && !/^encarregad/i.test(e.parentesco) ? ` (${e.parentesco})` : '';
      return { aluno: a.nome, encarregado: e ? `${e.nome}${parentesco}` : '', telefone: e?.telefone ?? '' };
    });
  },
};
