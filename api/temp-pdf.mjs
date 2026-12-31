import { readFileSync, writeFileSync } from 'node:fs';
import { FolhasHorario, CoresDisciplinas, HorasTempos } from './src/dominio/horario/index.js';
import { horario } from './src/pdf/documentos/horario.js';
const { depois: d } = JSON.parse(readFileSync(new URL('../web/e2e/capturas-dados.json', import.meta.url)));
const prof = new Map(d.professores.map((p) => [p.id, p]));
const aulas = d.horarios.flatMap((h) => { const t = d.turmas.find((x) => x.id === h.turma); return h.disciplinas.flatMap(({ disciplina, lugares }) => { const x = t.disciplinas.find((y) => y.id === disciplina); return lugares.map((l) => ({ turma: t.id, oposto: l >= 36, dia: Math.floor((l % 36) / 6) + 1, tempo: (l % 6) + 1, disciplina: { nome: x.nome, sigla: x.sigla }, professor: prof.get(x.professor) })); }); });
const f = new FolhasHorario({ turmas: d.turmas, aulas, horas: new HorasTempos(d.horas), cores: new CoresDisciplinas(d.turmas.flatMap((t) => t.disciplinas.map((x) => ({ nome: x.nome, plano: t.id })))) });
writeFileSync('/tmp/horario.pdf', await horario({ escola: { nome: 'Escola de Exemplo', provincia: 'Huíla', director: 'Direcção de Exemplo' }, anoLectivo: '2026/2027', hoje: '2026-12-31', titulo: 'Horário', folhas: [f.porTurma('t7')[0], f.porProfessor('p')[0]] }));
const s = f.porTurma('t7')[0]; writeFileSync('/tmp/semana.json', JSON.stringify({ dias: s.dias, blocos: s.blocos }));
