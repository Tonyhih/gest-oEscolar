// Teste de carga (k6) do lançamento de notas: docs/09-teste-de-carga.md.
// Só contra uma API LOCAL com a base de carga (carga/gerar-dados.sql). Nunca contra a produção.
//
//   K6_NO_USAGE_REPORT=true k6 run -e API=http://127.0.0.1:3000/api/v1 -e DADOS=/caminho/carga-dados.json \
//     -e RITMO=100 -e PDFS=120 -e DURACAO=3m carga/notas.js
//
// Modelo por ritmo de chegada: 3000 professores, cada um a gravar uma grelha a cada ~30 s, são
// RITMO=100 gravações por segundo (o pico do fim do trimestre é ~10×: RITMO=1000). Cada iteração é um
// professor ao acaso que abre a grelha de uma das suas turmas e grava as 40 notas de uma vez (como o
// ecrã «Lançar notas»). Em paralelo, os directores pedem a pauta do trimestre em PDF
// (DOCUMENTO=visao: a visão única da turma, um PDF ~2× mais pesado).
import http from 'k6/http';
import { check } from 'k6';
import { SharedArray } from 'k6/data';

const API = __ENV.API ?? 'http://127.0.0.1:3000/api/v1';
const RITMO = Number(__ENV.RITMO ?? 100);       // gravações por segundo
const PDFS = Number(__ENV.PDFS ?? 120);         // pautas em PDF por minuto
const DURACAO = __ENV.DURACAO ?? '3m';
const DOCUMENTO = __ENV.DOCUMENTO ?? 'pauta';    // pauta | visao

const professores = new SharedArray('professores', () => JSON.parse(open(__ENV.DADOS)).professores);
const directores = new SharedArray('directores', () => JSON.parse(open(__ENV.DADOS)).directores);

export const options = {
  scenarios: {
    professores: {
      executor: 'ramping-arrival-rate', exec: 'professor', timeUnit: '1s', startRate: Math.ceil(RITMO / 10),
      preAllocatedVUs: Math.min(400, RITMO * 2), maxVUs: Math.min(1500, RITMO * 10),
      stages: [{ duration: '30s', target: RITMO }, { duration: DURACAO, target: RITMO }],
    },
    directores: {
      executor: 'constant-arrival-rate', exec: 'director', rate: PDFS, timeUnit: '1m', duration: DURACAO,
      startTime: '30s', preAllocatedVUs: 20, maxVUs: 100,
    },
  },
  thresholds: {
    'http_req_duration{nome:gravar_notas}': ['p(95)<300'],
    'http_req_duration{nome:abrir_grelha}': ['p(95)<500'],
    'http_req_duration{nome:pauta_pdf}': ['p(95)<5000'],
    http_req_failed: ['rate<0.001'],
  },
  summaryTrendStats: ['avg', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
};

const nota = () => Math.round((8 + Math.random() * 12) * 10) / 10;
const aoAcaso = (lista) => lista[Math.floor(Math.random() * lista.length)];

export function professor() {
  const p = aoAcaso(professores);
  const aula = aoAcaso(p.aulas);
  const auth = { headers: { Authorization: `Bearer ${p.token}`, 'Content-Type': 'application/json' } };
  const url = `${API}/turmas/${aula.turma}/disciplinas/${aula.disciplina}/notas?trimestre=1`;
  const g = http.get(url, { ...auth, tags: { nome: 'abrir_grelha' } });
  if (!check(g, { 'grelha 200': (r) => r.status === 200 })) return;
  const corpo = g.json().map((l) => ({ matricula: l.matricula, ac: [nota(), nota(), null, null, null], npp: nota(), npt: nota() }));
  const r = http.put(url, JSON.stringify(corpo), { ...auth, tags: { nome: 'gravar_notas' }, responseType: 'none' });
  check(r, { 'gravar 200': (x) => x.status === 200 });
}

export function director() {
  const d = aoAcaso(directores);
  const caminho = DOCUMENTO === 'visao' ? 'visao-unica/pdf' : 'pautas/trimestres/1?formato=pdf';
  const r = http.get(`${API}/turmas/${d.turma}/${caminho}`,
    { headers: { Authorization: `Bearer ${d.token}` }, tags: { nome: 'pauta_pdf' }, responseType: 'none' });
  check(r, { 'pdf 200': (x) => x.status === 200 });
}
