<script setup>
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api, descarregar } from '@/api/cliente.js';
import { useAccao, usePedido } from '@/composables/usePedido.js';
import { nota1, notaInteira } from '@/util/formatar.js';
import { corDisciplina } from '@/util/disciplinas.js';
import { ESTADOS_TRIMESTRE, SITUACAO, nomeClassificacao, passo as passoDe, resumo, situacao, tituloMapa } from '@/util/mapaGeral.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import IconeMenu from '@/components/IconeMenu.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';
import VisaoUnica from '@/components/VisaoUnica.vue';

// Mapa geral do professor, por passos guardados no endereço (o botão «voltar» do telemóvel também funciona):
//   turma → «Mapa geral» (mini-pauta final) ou «Mapas trimestrais» → trimestre → o mapa, uma disciplina de cada vez;
//   ou «Visão única»: todas as disciplinas numa só tabela, com a MT dos três trimestres e a nota final.
const route = useRoute();
const router = useRouter();
const accao = useAccao();

const area = usePedido(() => api.get('/professores/eu'));
/** Só as turmas com grelha de notas onde o professor lecciona. */
const turmas = computed(() => (area.dados.value?.turmas ?? []).filter((t) => t.avaliacao === 'numerica' && t.disciplinas.length));
const q = computed(() => route.query);
const passo = computed(() => passoDe(q.value));
const turma = computed(() => turmas.value.find((t) => t.id === q.value.turma));
const vista = computed(() => q.value.vista);
const trimestre = computed(() => Number(q.value.trimestre) || null);
const disciplina = computed(() => turma.value?.disciplinas.find((d) => d.id === q.value.disciplina) ?? turma.value?.disciplinas[0]);
const minima = computed(() => Number(turma.value?.minimaAprovacao ?? 10));
const estadoDe = (n) => turma.value?.trimestres?.find((t) => t.numero === n)?.estado ?? 'fechado';

const ir = (query) => router.push({ query });
const irTurma = (t) => ir({ turma: t.id });
// Com uma só turma, escolhe-a logo; uma turma que já não existe volta à lista
watch(turmas, (lista) => {
  if (passo.value === 'turma' && lista.length === 1) router.replace({ query: { turma: lista[0].id } });
  else if (q.value.turma && lista.length && !turma.value) router.replace({ query: {} });
}, { immediate: true });

/** Um passo atrás; da escolha só se volta às turmas se houver mais do que uma. */
const anterior = computed(() => {
  const base = { turma: q.value.turma };
  if (passo.value === 'mapa' && vista.value === 'trimestral') return { ...base, vista: 'trimestral' };
  if (['mapa', 'trimestre', 'unica'].includes(passo.value)) return base;
  return turmas.value.length > 1 ? {} : null;
});
const voltar = () => anterior.value && ir(anterior.value);
const escolherDisciplina = (d) => router.replace({ query: { ...q.value, disciplina: d.id } });

// Setas, Home e End mudam de disciplina (padrão ARIA dos separadores)
function teclaDisciplina(e) {
  const lista = turma.value.disciplinas;
  const i = lista.findIndex((d) => d.id === disciplina.value.id);
  const j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: lista.length - 1 }[e.key];
  if (j === undefined) return;
  e.preventDefault();
  const d = lista[(j + lista.length) % lista.length];
  escolherDisciplina(d);
  document.getElementById(`disc-${d.id}`)?.focus();
}

// O mapa só carrega no último passo, e só a disciplina escolhida
const chave = computed(() => (passo.value === 'mapa' && turma.value && disciplina.value
  ? `${turma.value.id}|${disciplina.value.id}|${vista.value}|${trimestre.value ?? ''}` : ''));
const mapa = usePedido(async () => {
  const k = chave.value;
  const [t, d] = [turma.value, disciplina.value];
  if (vista.value === 'final') {
    const r = await api.get(`/turmas/${t.id}/disciplinas/${d.id}/resultados`);
    return { chave: k, final: true, classeDeExame: r.classeDeExame, tecnico: r.tecnico, nomeMedia: nomeClassificacao(r.nomeMedia), linhas: r.linhas };
  }
  const linhas = await api.get(`/turmas/${t.id}/disciplinas/${d.id}/notas`, { trimestre: trimestre.value });
  return { chave: k, final: false, linhas: [...linhas].sort((a, b) => a.aluno.nome.localeCompare(b.aluno.nome, 'pt')) };
}, { imediato: false });
watch(chave, (k) => { if (k) mapa.executar(); }, { immediate: true });
/** Só o mapa da disciplina escolhida (um pedido antigo que chegue tarde não aparece). */
const m = computed(() => (mapa.dados.value?.chave === chave.value ? mapa.dados.value : null));
const notaDe = (l) => (m.value.final ? l.notaFinal : l.mt);
const r = computed(() => (m.value ? resumo(m.value.linhas.map(notaDe), minima.value) : null));
const negativa = (v) => situacao(v, minima.value) === 'negativa';
// Mini-pauta final, colunas de cada trimestre: MAC, CPP e MT no ensino geral (no 3.º trimestre das classes de exame
// só MAC e MT, porque a MT é o MAC); MAC, CP1, CP2 e MT no técnico.
const P = {
  mac: { chave: 'mac', nome: 'MAC', titulo: 'Média das avaliações contínuas' },
  cpp: { chave: 'cpp', nome: 'CPP', titulo: 'Classificação da prova do professor' },
  cp1: { chave: 'cpp', nome: 'CP1', titulo: '1.ª prova do professor' },
  cp2: { chave: 'cp2', nome: 'CP2', titulo: '2.ª prova do professor' },
  mt: { chave: 'mt', nome: 'MT', titulo: 'Média do trimestre' },
};
function partesDe(k) {
  if (m.value?.tecnico) return [P.mac, P.cp1, P.cp2, P.mt];
  return m.value?.classeDeExame && k === 3 ? [P.mac, P.mt] : [P.mac, P.cpp, P.mt];
}
// Mapa trimestral: as provas são CP1 e CP2 no técnico; no 3.º trimestre das classes de exame do geral não há provas
const provasTrimestre = computed(() => {
  if (turma.value?.tecnico) return [{ campo: 'npp', nome: 'CP1', titulo: '1.ª prova do professor' }, { campo: 'npt', nome: 'CP2', titulo: '2.ª prova do professor' }];
  if (turma.value?.classeDeExame && trimestre.value === 3) return [];
  return [{ campo: 'npp', nome: 'NPP', titulo: 'Nota da prova do professor' }, { campo: 'npt', nome: 'NPT', titulo: 'Nota da prova trimestral' }];
});
const parte = (l, k, c) => l.trimestres?.[k]?.[c] ?? null;
// No telemóvel não cabe tudo: vê-se um grupo de colunas de cada vez (um trimestre ou a classificação final)
const GRUPOS = [{ id: 'g1', nome: '1.º T' }, { id: 'g2', nome: '2.º T' }, { id: 'g3', nome: '3.º T' }, { id: 'gf', nome: 'Final' }];
const grupo = ref('gf');

const titulo = computed(() => tituloMapa(turma.value, vista.value, trimestre.value));
function pdf() {
  const [t, d] = [turma.value, disciplina.value];
  return accao.correr(() => (vista.value === 'final'
    ? descarregar(`/turmas/${t.id}/disciplinas/${d.id}/mini-pauta-final`, `mini-pauta-final-${d.sigla}.pdf`)
    : descarregar(`/turmas/${t.id}/disciplinas/${d.id}/mini-pauta`, `mini-pauta-${d.sigla}-${trimestre.value}-trimestre.pdf`,
      { trimestre: trimestre.value })));
}
</script>

<template>
  <EstadoPedido :carregando="area.carregando.value" :erro="area.erro.value" :vazio="turmas.length === 0"
                texto-vazio="Não tem turmas com notas no ano lectivo activo." @repetir="area.executar()">
    <!-- 1. Turma -->
    <template v-if="passo === 'turma'">
      <h1 class="h4 mb-1">Mapa geral</h1>
      <p class="text-body-secondary mb-3">Escolha a turma.</p>
      <div class="row g-3">
        <div v-for="t in turmas" :key="t.id" class="col-12 col-md-6 col-xl-4">
          <button type="button" class="cartao-escolha w-100 text-start" :data-turma="t.designacao" @click="irTurma(t)">
            <span class="d-flex justify-content-between align-items-start gap-2">
              <span class="fw-bold fs-5">{{ t.designacao }}</span>
              <span v-if="t.ehDirectorTurma" class="badge text-bg-warning">Director de turma</span>
            </span>
            <span class="d-block text-body-secondary small mb-2">{{ t.totalAlunos }} alunos · {{ t.disciplinas.length }} disciplina{{ t.disciplinas.length === 1 ? '' : 's' }}</span>
            <span class="d-flex flex-wrap gap-1">
              <span v-for="d in t.disciplinas" :key="d.id" class="pastilha" :class="corDisciplina(d.sigla)">{{ d.sigla }}</span>
            </span>
          </button>
        </div>
      </div>
    </template>

    <!-- 2. Mapa geral ou mapas trimestrais -->
    <template v-else-if="passo === 'escolha' && turma">
      <button v-if="anterior" type="button" class="btn btn-link px-0 mb-2 voltar" @click="voltar">← Turmas</button>
      <h1 class="h4 mb-1">Mapa geral</h1>
      <p class="text-body-secondary mb-3">{{ turma.designacao }} · {{ turma.totalAlunos }} alunos</p>
      <div class="row g-3">
        <div class="col-12 col-md-6 col-xl-4">
          <button type="button" class="cartao-escolha grande w-100 text-start" @click="ir({ turma: turma.id, vista: 'final' })">
            <span class="icone"><IconeMenu nome="painel" :tamanho="28" /></span>
            <span class="d-block fw-bold fs-5">Mapa geral</span>
            <span class="d-block text-body-secondary">Mini-pauta final de cada disciplina: MAC, provas e MT de cada trimestre, média anual e nota final de cada aluno.</span>
          </button>
        </div>
        <div class="col-12 col-md-6 col-xl-4">
          <button type="button" class="cartao-escolha grande w-100 text-start" @click="ir({ turma: turma.id, vista: 'trimestral' })">
            <span class="icone"><IconeMenu nome="notas" :tamanho="28" /></span>
            <span class="d-block fw-bold fs-5">Mapas trimestrais</span>
            <span class="d-block text-body-secondary">O MAC, as provas e a MT de um trimestre, disciplina a disciplina.</span>
          </button>
        </div>
        <div class="col-12 col-md-6 col-xl-4">
          <button type="button" class="cartao-escolha grande w-100 text-start" @click="ir({ turma: turma.id, vista: 'unica' })">
            <span class="icone"><IconeMenu nome="conselho" :tamanho="28" /></span>
            <span class="d-block fw-bold fs-5">Visão única</span>
            <span class="d-block text-body-secondary">Todas as suas disciplinas numa só tabela: a MT dos três trimestres e a nota final de cada aluno.</span>
          </button>
        </div>
      </div>
    </template>

    <!-- 3. Trimestre -->
    <template v-else-if="passo === 'trimestre' && turma">
      <button type="button" class="btn btn-link px-0 mb-2 voltar" @click="voltar">← Voltar</button>
      <h1 class="h4 mb-1">Mapas trimestrais</h1>
      <p class="text-body-secondary mb-3">{{ turma.designacao }} · escolha o trimestre.</p>
      <div class="row g-3">
        <div v-for="n in 3" :key="n" class="col-12 col-md-4">
          <button type="button" class="cartao-escolha w-100 text-start" :data-trimestre="n"
                  @click="ir({ turma: turma.id, vista: 'trimestral', trimestre: n })">
            <span class="d-flex justify-content-between align-items-center gap-2">
              <span class="fw-bold fs-5">{{ n }}.º trimestre</span>
              <span class="badge" :class="ESTADOS_TRIMESTRE[estadoDe(n)].classe">{{ ESTADOS_TRIMESTRE[estadoDe(n)].texto }}</span>
            </span>
            <span class="d-block text-body-secondary small mt-1">{{ ESTADOS_TRIMESTRE[estadoDe(n)].descricao }}</span>
          </button>
        </div>
      </div>
    </template>

    <!-- Visão única: os três trimestres e a nota final de todas as disciplinas -->
    <template v-else-if="passo === 'unica' && turma">
      <VisaoUnica :key="turma.id" :turma="turma" @voltar="voltar" />
    </template>

    <!-- 4. O mapa, num ecrã próprio -->
    <template v-else-if="passo === 'mapa' && turma">
      <div class="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-3">
        <div>
          <button type="button" class="btn btn-link px-0 mb-1 voltar" @click="voltar">← Voltar</button>
          <h1 class="h4 mb-0">{{ titulo }}</h1>
        </div>
        <button type="button" class="btn btn-primary d-inline-flex align-items-center gap-2" :disabled="accao.ocupado.value || !m" @click="pdf">
          <IconeMenu nome="imprimir" :tamanho="16" />{{ accao.ocupado.value ? 'A preparar…' : 'Imprimir PDF' }}
        </button>
      </div>
      <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />

      <div class="disciplinas mb-3" role="tablist" aria-label="Disciplina" @keydown="teclaDisciplina">
        <button v-for="d in turma.disciplinas" :id="`disc-${d.id}`" :key="d.id" type="button" role="tab"
                class="disciplina" :class="[corDisciplina(d.sigla), { activa: d.id === disciplina?.id }]"
                :aria-selected="d.id === disciplina?.id" :tabindex="d.id === disciplina?.id ? 0 : -1" :title="d.nome"
                aria-controls="mapa-painel" @click="escolherDisciplina(d)">{{ d.sigla }}</button>
      </div>

      <div id="mapa-painel" role="tabpanel" :aria-labelledby="disciplina ? `disc-${disciplina.id}` : undefined">
        <EstadoPedido :carregando="mapa.carregando.value" :erro="mapa.erro.value" :vazio="!!m && m.linhas.length === 0"
                      texto-vazio="Não há alunos avaliados nesta turma." @repetir="mapa.executar()">
          <template v-if="m && r">
            <p class="fw-semibold mb-2">{{ disciplina?.nome }}</p>
            <div class="resumo mb-3">
              <div class="indicador" data-indicador="positivas"><span class="valor text-success">{{ r.positiva }}</span><span>Aptos</span></div>
              <div class="indicador" data-indicador="negativas"><span class="valor text-danger">{{ r.negativa }}</span><span>N/Aptos</span></div>
              <div class="indicador" data-indicador="incompletas"><span class="valor">{{ r.incompleta }}</span><span>Incompletas</span></div>
              <div class="indicador" data-indicador="media"><span class="valor">{{ nota1(r.media) }}</span><span>Média da turma</span></div>
            </div>

            <div v-if="m.final" class="btn-group w-100 mb-2 d-sm-none" role="group" aria-label="Colunas a mostrar">
              <button v-for="g in GRUPOS" :key="g.id" type="button" class="btn btn-sm"
                      :class="grupo === g.id ? 'btn-primary' : 'btn-outline-primary'" :aria-pressed="grupo === g.id"
                      @click="grupo = g.id">{{ g.nome }}</button>
            </div>
            <div class="card shadow-sm">
              <div class="table-responsive">
                <table id="mapa-geral" class="table table-sm align-middle mb-0 mapa" :class="m.final ? ['por-grupos', `ver-${grupo}`] : []">
                  <thead v-if="m.final">
                    <tr class="grupos-cabecalho">
                      <th class="num" rowspan="2">N.º</th><th class="nome" rowspan="2">Aluno</th>
                      <th v-for="k in 3" :key="k" :colspan="partesDe(k).length" class="text-center grupo" :class="`g${k}`">{{ k }}.º trimestre</th>
                      <th :colspan="m.classeDeExame ? 3 : 1" class="text-center grupo gf">Classificação final</th>
                      <th class="situacao" rowspan="2">Situação</th>
                    </tr>
                    <tr>
                      <template v-for="k in 3" :key="k">
                        <th v-for="c in partesDe(k)" :key="c.chave" class="text-center" :class="[`g${k}`, { destaque: c.chave === 'mt', inicio: c.chave === 'mac' }]"
                            :title="`${c.titulo} (${k}.º trimestre)`">{{ c.nome }}</th>
                      </template>
                      <th class="text-center gf inicio" :class="{ destaque: !m.classeDeExame }"
                          :title="m.classeDeExame ? '(MT1 + MT2 + MT3) / 3' : '(MT1 + MT2 + MT3) / 3, arredondada'">{{ m.nomeMedia }}</th>
                      <template v-if="m.classeDeExame"><th class="text-center gf" title="Prova final (exame)">PF</th>
                        <th class="text-center destaque gf" title="Classificação final: CAP × 0,4 + PF × 0,6, arredondada">CF</th></template>
                    </tr>
                  </thead>
                  <thead v-else>
                    <tr>
                      <th class="num">N.º</th><th class="nome">Aluno</th>
                      <th class="text-center" title="Média das avaliações contínuas">MAC</th>
                      <th v-for="p in provasTrimestre" :key="p.campo" class="text-center" :title="p.titulo">{{ p.nome }}</th>
                      <th class="text-center destaque" title="Média do trimestre">MT</th>
                      <th class="situacao">Situação</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="(l, i) in m.linhas" :key="l.matricula">
                      <td class="num text-body-secondary">{{ i + 1 }}</td>
                      <td class="nome">{{ l.aluno.nome }}</td>
                      <template v-if="m.final">
                        <template v-for="k in 3" :key="k">
                          <td v-for="c in partesDe(k)" :key="c.chave" class="text-center" :data-parte="`${c.chave}${k}`"
                              :class="[`g${k}`, { destaque: c.chave === 'mt', 'fw-semibold': c.chave === 'mt', inicio: c.chave === 'mac', negativa: negativa(parte(l, k - 1, c.chave)) }]">
                            {{ nota1(parte(l, k - 1, c.chave)) }}</td>
                        </template>
                        <!-- A nota que conta fica arredondada: a CF (ou MF no técnico) -->
                        <template v-if="m.classeDeExame">
                          <td class="text-center gf inicio" :class="{ negativa: negativa(l.mfd) }">{{ nota1(l.mfd) }}</td>
                          <td class="text-center gf" :class="{ negativa: negativa(l.exame) }">{{ nota1(l.exame) }}</td>
                        </template>
                        <td class="text-center destaque fw-bold gf" :class="{ negativa: negativa(l.notaFinal), inicio: !m.classeDeExame }" data-coluna="nota-final">
                          {{ notaInteira(l.notaFinal) }}<sup v-if="l.votos" class="ms-1" title="Inclui votos do conselho de notas">v</sup>
                        </td>
                      </template>
                      <template v-else>
                        <td v-for="c in ['mac', ...provasTrimestre.map((p) => p.campo)]" :key="c" class="text-center" :class="{ negativa: negativa(l[c]) }">{{ nota1(l[c]) }}</td>
                        <td class="text-center destaque fw-bold" :class="{ negativa: negativa(l.mt) }">{{ nota1(l.mt) }}</td>
                      </template>
                      <td class="situacao" :class="SITUACAO[situacao(notaDe(l), minima)].classe">
                        <span class="ponto" aria-hidden="true"></span>{{ SITUACAO[situacao(notaDe(l), minima)].texto }}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
            <p class="small text-body-secondary mt-2 mb-0">
              <template v-if="m.final">MAC: média das avaliações contínuas ·
                <template v-if="m.tecnico">CP1 e CP2: provas do professor · MT = (MAC + CP1 + CP2) / 3 ·</template>
                <template v-else>CPP: classificação da prova do professor · MT: média do trimestre<template v-if="m.classeDeExame"> (no 3.º, MT = MAC)</template> ·</template>
                {{ m.nomeMedia }} = (MT1 + MT2 + MT3) / 3<template v-if="m.classeDeExame"> · PF: prova final (exame) · CF = {{ m.nomeMedia }} × 0,4 + PF × 0,6</template>.
                {{ m.classeDeExame ? 'A CF' : `A ${m.nomeMedia}` }} é arredondada à unidade<template v-if="m.linhas.some((l) => l.votos)"> (v: inclui votos do conselho)</template>.
                Apto: {{ m.classeDeExame ? 'CF' : m.nomeMedia }} igual ou acima de {{ minima }} · N/Apto: abaixo.</template>
              <template v-else-if="turma?.tecnico">MAC: média das avaliações contínuas · CP1 e CP2: provas do professor · MT = (MAC + CP1 + CP2) / 3.</template>
              <template v-else-if="!provasTrimestre.length">MAC: média das avaliações contínuas · no 3.º trimestre da classe de exame, MT = MAC.</template>
              <template v-else>MAC: média das avaliações contínuas · NPP: prova do professor · NPT: prova trimestral · MT: média do trimestre.</template>
              A vermelho, as notas abaixo de {{ minima }} valores.
            </p>
          </template>
        </EstadoPedido>
      </div>
    </template>
  </EstadoPedido>
</template>

<style scoped>
.voltar { text-decoration: none; font-weight: 600; }
.pastilha {
  display: inline-block; padding: 0.1rem 0.55rem; border-radius: 999px; font-size: 0.75rem; font-weight: 700;
  background: var(--disc-fundo); color: var(--disc-texto);
}
.cartao-escolha {
  display: block; height: 100%; padding: 1rem 1.1rem; border: 1px solid var(--ge-borda); border-radius: 0.9rem;
  background: var(--bs-body-bg); color: inherit; box-shadow: 0 1px 2px rgb(0 0 0 / 4%);
  transition: border-color 0.15s, box-shadow 0.15s, transform 0.15s;
}
.cartao-escolha:hover, .cartao-escolha:focus-visible {
  border-color: var(--ge-azul); box-shadow: 0 6px 18px rgb(0 0 0 / 8%); transform: translateY(-1px);
}
.cartao-escolha.grande { display: flex; flex-direction: column; justify-content: flex-start; padding: 1.4rem 1.3rem; }
.cartao-escolha .icone {
  display: inline-flex; align-items: center; justify-content: center; width: 3rem; height: 3rem; margin-bottom: 0.75rem;
  border-radius: 0.8rem; background: var(--bs-primary-bg-subtle); color: var(--bs-primary);
}
.disciplinas { display: flex; flex-wrap: wrap; gap: 0.4rem; }
.disciplina {
  border: 2px solid transparent; border-radius: 999px; padding: 0.3rem 0.9rem; font-weight: 800; font-size: 0.85rem;
  background: var(--disc-fundo); color: var(--disc-texto); opacity: 0.65;
}
.disciplina.activa { opacity: 1; border-color: currentColor; }
.resumo { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 0.5rem; }
.indicador {
  display: flex; flex-direction: column; padding: 0.6rem 0.8rem; border: 1px solid var(--ge-borda); border-radius: 0.75rem;
  background: var(--bs-body-bg); font-size: 0.8rem; color: var(--bs-secondary-color);
}
.indicador .valor { font-size: 1.4rem; font-weight: 800; line-height: 1.2; color: var(--bs-body-color); }
.indicador .valor.text-success { color: var(--bs-success) !important; }
.indicador .valor.text-danger { color: var(--bs-danger) !important; }
.mapa { font-size: 0.9rem; }
.mapa thead th { background: var(--ge-cabecalho-tabela); font-size: 0.8rem; white-space: nowrap; }
.mapa td { white-space: nowrap; }
.mapa .num { width: 2.5rem; }
.mapa .nome { min-width: 14rem; white-space: normal; }
.mapa .destaque { background: var(--bs-primary-bg-subtle); }
.mapa .grupo { border-bottom: 0; text-transform: none; letter-spacing: 0; }
/* Separa os trimestres com uma linha vertical */
.mapa .inicio, .mapa .grupo { border-left: 2px solid var(--ge-borda); }
.mapa .negativa { color: var(--bs-danger); font-weight: 700; }
.situacao { font-weight: 600; font-size: 0.85rem; }
.situacao .ponto { display: inline-block; width: 0.5rem; height: 0.5rem; border-radius: 50%; background: currentColor; margin-right: 0.35rem; }
@media (max-width: 575.98px) {
  .resumo { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .mapa { font-size: 0.82rem; }
  .mapa .nome { min-width: 7rem; }
  .mapa .num { display: none; }
  /* Mini-pauta final: só o grupo escolhido (um trimestre ou a classificação final) */
  .mapa.por-grupos :is(.g1, .g2, .g3, .gf) { display: none; }
  .mapa.ver-g1 .g1, .mapa.ver-g2 .g2, .mapa.ver-g3 .g3, .mapa.ver-gf .gf { display: table-cell; }
  .mapa .inicio, .mapa .grupo { border-left: 0; }
  .mapa th, .mapa td { padding-inline: 0.22rem; }
  .mapa thead th { font-size: 0.72rem; }
  /* No telemóvel a situação fica só com o ponto de cor */
  .situacao { font-size: 0 !important; width: 1.2rem; }
  .situacao .ponto { margin-right: 0; width: 0.65rem; height: 0.65rem; }
}
</style>
