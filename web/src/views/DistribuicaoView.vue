<script setup>
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { anosLectivos } from '@/api/recursos/estrutura.js';
import { professores as recursoProfessores } from '@/api/recursos/academico.js';
import { turmas as recursoTurmas } from '@/api/recursos/turmas.js';
import { usePedido, useAccao } from '@/composables/usePedido.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';
import { vRotulos } from '@/directivas/rotulos.js';

// Distribuição dos professores pelas disciplinas e turmas do ano (director, subdirector pedagógico e
// coordenador). Grava-se tudo o que mudou de uma vez (ou uma turma de cada vez); a carga de cada professor soma as horas por semana
// (carga horária do plano curricular) das disciplinas que lhe ficam atribuídas.
const route = useRoute();
const router = useRouter();
const anos = usePedido(() => anosLectivos.listar(), { inicial: [] });
const anoId = ref('');
watch(() => anos.dados.value, (lista) => { if (!anoId.value) anoId.value = lista.find((a) => a.activo)?.id ?? lista[0]?.id ?? ''; });

const escolha = ref({}); // { turmaId: { disciplinaId: professorId | '' } }
const gravado = ref({}); // o que está na base de dados, para saber o que mudou
const dados = usePedido(async () => {
  if (!anoId.value) return { turmas: [], professores: [] };
  const r = await recursoProfessores.distribuicao({ anoLectivo: anoId.value });
  const mapa = Object.fromEntries(r.turmas.map((t) => [t.id, Object.fromEntries(t.disciplinas.map((d) => [d.id, d.professor ?? '']))]));
  gravado.value = mapa;
  escolha.value = JSON.parse(JSON.stringify(mapa)); // cópia (só textos): structuredClone falta nos iPhone com iOS < 15.4
  return r;
}, { inicial: { turmas: [], professores: [] }, imediato: false });
watch(anoId, () => dados.executar());

const filtroTurma = ref(route.query.turma ?? '');
watch(filtroTurma, (v) => router.replace({ query: { ...route.query, turma: v || undefined } }));
watch(() => route.query.turma, (q) => { if ((q ?? '') !== filtroTurma.value) filtroTurma.value = q ?? ''; });
const soPorAtribuir = ref(false);
const turmasVisiveis = computed(() => dados.dados.value.turmas
  .filter((t) => !filtroTurma.value || t.id === filtroTurma.value)
  // «Só sem professor» olha para o que está gravado: a linha não desaparece logo que se escolhe o professor
  .map((t) => ({ ...t, disciplinas: t.disciplinas.filter((d) => !soPorAtribuir.value || !gravado.value[t.id]?.[d.id]) }))
  .filter((t) => t.disciplinas.length));

// «?sem=1» (aviso do início e «Atribuir» do acompanhamento): abre só com as disciplinas sem professor
if (route.query.sem === '1') soPorAtribuir.value = true;

const professores = computed(() => dados.dados.value.professores);
const nomeProf = computed(() => Object.fromEntries(professores.value.map((p) => [p.id, p.nome])));
/** Opções de uma disciplina: primeiro quem a lecciona; inactivos só se já estiverem atribuídos. */
function opcoes(turmaId, d) {
  const actual = escolha.value[turmaId]?.[d.id];
  const validos = professores.value.filter((p) => p.estado === 'activo' || p.id === actual);
  return {
    leccionam: validos.filter((p) => p.disciplinas.includes(d.id)),
    outros: validos.filter((p) => !p.disciplinas.includes(d.id)),
  };
}

const mudou = (turmaId) => Object.entries(escolha.value[turmaId] ?? {}).some(([d, p]) => (gravado.value[turmaId]?.[d] ?? '') !== p);
const porGravar = computed(() => dados.dados.value.turmas.filter((t) => mudou(t.id)).length);
const semProfessor = computed(() => dados.dados.value.turmas.reduce((n, t) => n + t.disciplinas.filter((d) => !escolha.value[t.id]?.[d.id]).length, 0));
const totalDisciplinas = computed(() => dados.dados.value.turmas.reduce((n, t) => n + t.disciplinas.length, 0));

// Carga por professor, com o que está escolhido (gravado ou não)
const cargas = computed(() => {
  const m = new Map();
  for (const t of dados.dados.value.turmas) {
    for (const d of t.disciplinas) {
      const p = escolha.value[t.id]?.[d.id];
      if (!p) continue;
      const c = m.get(p) ?? { id: p, nome: nomeProf.value[p] ?? '—', horas: 0, semCarga: 0, turmas: new Set(), disciplinas: 0 };
      if (d.carga) c.horas += d.carga; else c.semCarga += 1;
      c.turmas.add(t.id);
      c.disciplinas += 1;
      m.set(p, c);
    }
  }
  return [...m.values()].map((c) => ({ ...c, turmas: c.turmas.size })).sort((a, b) => b.horas - a.horas || a.nome.localeCompare(b.nome, 'pt'));
});
const semDistribuicao = computed(() => professores.value.filter((p) => p.estado === 'activo' && !cargas.value.some((c) => c.id === p.id)));

const accao = useAccao();
const aGravar = ref('');
const listaDe = (t) => Object.entries(escolha.value[t.id]).filter(([, p]) => p).map(([disciplina, professor]) => ({ disciplina, professor }));
/** Depois de gravar uma turma: o que a API devolveu passa a ser o gravado. */
function aceitar(t, r) {
  const novo = Object.fromEntries(t.disciplinas.map((d) => [d.id, '']));
  for (const a of r) novo[a.disciplina] = a.professor;
  gravado.value = { ...gravado.value, [t.id]: novo };
  escolha.value = { ...escolha.value, [t.id]: { ...novo } };
}
async function gravar(t) {
  aGravar.value = t.id;
  const r = await accao.correr(() => recursoTurmas.gravarAtribuicoes(t.id, listaDe(t)), `${t.designacao}: distribuição gravada.`);
  aGravar.value = '';
  if (r) aceitar(t, r);
}
/** Grava todas as turmas alteradas de uma vez (uma gravação por turma na API, cada uma na auditoria). */
async function gravarTodas() {
  const alteradas = dados.dados.value.turmas.filter((t) => mudou(t.id));
  if (!alteradas.length) return;
  aGravar.value = 'todas';
  const falharam = [];
  await accao.correr(async () => {
    for (const t of alteradas) {
      try { aceitar(t, await recursoTurmas.gravarAtribuicoes(t.id, listaDe(t), undefined, { fila: false })); }
      catch (e) { falharam.push(`${t.designacao} (${e.message})`); }
    }
    if (falharam.length) throw new Error(`Não foi possível gravar: ${falharam.join('; ')}.`);
    return true;
  }, alteradas.length === 1 ? `${alteradas[0].designacao}: distribuição gravada.` : `${alteradas.length} turmas gravadas.`);
  aGravar.value = '';
}
function repor(t) { escolha.value = { ...escolha.value, [t.id]: { ...gravado.value[t.id] } }; }
</script>

<template>
  <div class="d-flex flex-wrap justify-content-between align-items-end gap-2 mb-3">
    <div>
      <h1 class="h4 mb-0">Distribuição de professores</h1>
      <span class="text-body-secondary small">Quem lecciona cada disciplina em cada turma. Escolha em várias turmas e grave tudo de uma vez.</span>
    </div>
    <div class="d-flex flex-wrap gap-2 align-items-center">
      <label for="d-ano" class="small">Ano lectivo</label>
      <select id="d-ano" v-model="anoId" class="form-select form-select-sm w-auto">
        <option v-for="a in anos.dados.value" :key="a.id" :value="a.id">{{ a.designacao }}{{ a.activo ? ' (activo)' : '' }}</option>
      </select>
    </div>
  </div>
  <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />

  <EstadoPedido :carregando="dados.carregando.value" :erro="dados.erro.value" :vazio="!dados.dados.value.turmas.length"
                texto-vazio="Ainda não há turmas neste ano lectivo (ou nenhuma dos cursos que coordena)." @repetir="dados.executar()">
    <div class="row g-3">
      <div class="col-lg-8 vstack gap-3">
        <div class="d-flex flex-wrap gap-3 align-items-center">
          <div class="d-flex gap-2 align-items-center">
            <label for="d-turma" class="small">Turma</label>
            <select id="d-turma" v-model="filtroTurma" class="form-select form-select-sm w-auto">
              <option value="">Todas</option>
              <option v-for="t in dados.dados.value.turmas" :key="t.id" :value="t.id">{{ t.designacao }}</option>
            </select>
          </div>
          <div class="form-check mb-0">
            <input id="d-por-atribuir" v-model="soPorAtribuir" class="form-check-input" type="checkbox" />
            <label class="form-check-label small" for="d-por-atribuir">Só disciplinas sem professor</label>
          </div>
          <span class="small ms-auto" data-resumo-distribuicao>
            <strong :class="semProfessor ? 'text-danger' : 'text-success'">{{ totalDisciplinas - semProfessor }} de {{ totalDisciplinas }}</strong> disciplinas com professor<template v-if="porGravar"> ·
              <span class="text-warning-emphasis fw-semibold">{{ porGravar }} {{ porGravar === 1 ? 'turma por gravar' : 'turmas por gravar' }}</span></template>
          </span>
          <button v-if="porGravar" type="button" class="btn btn-sm btn-primary" :disabled="accao.ocupado.value" data-gravar-todas @click="gravarTodas">
            {{ aGravar === 'todas' ? 'A gravar…' : porGravar === 1 ? 'Gravar' : `Gravar as ${porGravar} turmas` }}</button>
        </div>

        <p v-if="!turmasVisiveis.length" class="text-body-secondary small mb-0">Todas as disciplinas têm professor.</p>
        <form v-for="t in turmasVisiveis" :key="t.id" class="card shadow-sm" :aria-label="`Distribuição da ${t.designacao}`" @submit.prevent="gravar(t)">
          <div class="card-header d-flex flex-wrap justify-content-between align-items-center gap-2">
            <h2 class="h6 mb-0">{{ t.designacao }}</h2>
            <span v-if="mudou(t.id)" class="badge text-bg-warning">por gravar</span>
          </div>
          <p v-if="!t.disciplinas.length" class="card-body small text-body-secondary mb-0">A classe ainda não tem plano curricular.</p>
          <div v-else v-rotulos class="table-responsive tabela-cartoes">
            <table class="table table-sm mb-0 align-middle">
              <thead><tr><th>Disciplina</th><th class="text-end">Horas/sem.</th><th style="min-width: 15rem">Professor(a)</th></tr></thead>
              <tbody>
                <tr v-for="d in t.disciplinas" :key="d.id" :class="{ 'table-warning': !escolha[t.id][d.id] }">
                  <td><label :for="`d-${t.id}-${d.id}`">{{ d.nome }}</label> <span class="text-body-secondary small">({{ d.sigla }})</span>
                    <span v-if="d.chave" class="badge text-bg-warning ms-1">chave</span></td>
                  <td class="text-end small">{{ d.carga ?? '—' }}</td>
                  <td>
                    <select :id="`d-${t.id}-${d.id}`" v-model="escolha[t.id][d.id]" class="form-select form-select-sm" :aria-label="`Professor de ${d.nome} na ${t.designacao}`">
                      <option value="">— sem professor —</option>
                      <optgroup v-if="opcoes(t.id, d).leccionam.length" :label="`Leccionam ${d.sigla}`">
                        <option v-for="p in opcoes(t.id, d).leccionam" :key="p.id" :value="p.id">{{ p.nome }}</option>
                      </optgroup>
                      <optgroup v-if="opcoes(t.id, d).outros.length" label="Outros professores">
                        <option v-for="p in opcoes(t.id, d).outros" :key="p.id" :value="p.id">{{ p.nome }}</option>
                      </optgroup>
                    </select>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div v-if="t.disciplinas.length" class="card-footer d-flex gap-2">
            <button type="submit" class="btn btn-sm btn-primary" :disabled="!mudou(t.id) || accao.ocupado.value">
              {{ aGravar === t.id ? 'A gravar…' : `Gravar ${t.designacao.split(' – ')[0]}` }}</button>
            <button v-if="mudou(t.id)" type="button" class="btn btn-sm btn-outline-secondary" @click="repor(t)">Desfazer</button>
          </div>
        </form>
      </div>

      <aside class="col-lg-4">
        <section class="card shadow-sm sticky-lg-top" style="top: 1rem" aria-labelledby="t-cargas" data-cargas>
          <div class="card-header"><h2 id="t-cargas" class="h6 mb-0">Carga por professor</h2></div>
          <ul class="list-group list-group-flush small">
            <li v-for="c in cargas" :key="c.id" class="list-group-item d-flex justify-content-between gap-2">
              <span>{{ c.nome }}<br /><span class="text-body-secondary">{{ c.disciplinas }} {{ c.disciplinas === 1 ? 'disciplina' : 'disciplinas' }} ·
                {{ c.turmas }} {{ c.turmas === 1 ? 'turma' : 'turmas' }}</span></span>
              <span class="text-nowrap fw-semibold" :title="c.semCarga ? `${c.semCarga} sem carga horária definida` : ''">{{ c.horas }} h<template v-if="c.semCarga">*</template></span>
            </li>
            <li v-if="!cargas.length" class="list-group-item text-body-secondary">Ainda ninguém tem disciplinas atribuídas.</li>
          </ul>
          <div v-if="semDistribuicao.length" class="card-footer small">
            <strong>Sem disciplinas:</strong> {{ semDistribuicao.map((p) => p.nome).join(', ') }}
          </div>
          <div class="card-footer small text-body-secondary">Horas por semana, da carga horária de cada disciplina (Configuração › Carga horária).</div>
        </section>
      </aside>
    </div>
  </EstadoPedido>
</template>
