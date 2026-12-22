<script setup>
import { computed, nextTick, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api } from '@/api/cliente.js';
import { acompanhamento as recursoAcompanhamento } from '@/api/recursos/academico.js';
import { pautas } from '@/api/recursos/notas.js';
import { useAccao, usePedido } from '@/composables/usePedido.js';
import { nota1 } from '@/util/formatar.js';
import {
  SEPARADORES_ACOMPANHAMENTO as SEPARADORES, atrasosPorProfessor, filtrarLancamento, ligacaoWhatsApp,
  mensagemProfessor, nivelPercentagem, textoLembretes, textoPrazo, textoPublicacaoLote, turmasProntas,
} from '@/util/direccao.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import IconeMenu from '@/components/IconeMenu.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';

// Acompanhamento pedagógico da escola (director e subdirector pedagógico), num trimestre:
//   Lançamento — cada turma e disciplina, com o professor e quantos alunos têm MT; lembrar por WhatsApp;
//   Aproveitamento — % de positivas e média por classe e disciplina, com PDF para a reunião pedagógica;
//   Em risco — os alunos em risco de todas as turmas (as regras do director de turma).
// O separador, o trimestre, a classe e os filtros ficam no endereço.
const route = useRoute();
const router = useRouter();
const accao = useAccao();
const q = computed(() => route.query);
const separador = computed(() => (SEPARADORES.some((s) => s.id === q.value.separador) ? q.value.separador : 'lancamento'));
const trimestrePedido = computed(() => Number(q.value.trimestre) || undefined);
const classe = computed(() => q.value.classe ?? '');
const atrasados = computed(() => q.value.todos !== '1');
const vista = computed(() => (q.value.vista === 'professor' ? 'professor' : 'turma'));
const mudar = (alt) => router.replace({ query: { ...q.value, ...alt } });

const pedido = usePedido(() => recursoAcompanhamento.obter({ trimestre: trimestrePedido.value }));
const a = computed(() => pedido.dados.value);
const n = computed(() => a.value?.trimestre);
// O trimestre muda o pedido (também com o «voltar»); os outros filtros são só de apresentação
const escolherTrimestre = (t) => mudar({ trimestre: t });
watch(trimestrePedido, () => pedido.executar());

const classes = computed(() => {
  const vistas = new Map();
  for (const l of a.value?.lancamento?.linhas ?? []) if (!vistas.has(l.classe)) vistas.set(l.classe, l.turma.designacao.split(' ')[0]);
  for (const r of a.value?.emRisco ?? []) if (!vistas.has(r.classe)) vistas.set(r.classe, r.turma.designacao.split(' ')[0]);
  return [...vistas].map(([codigo, texto]) => ({ codigo, texto: codigo === 'INI' ? 'Iniciação' : `${texto} classe` }));
});

// ---- Lançamento
const prazo = computed(() => textoPrazo(a.value?.lancamento?.prazo, a.value?.lancamento?.diasParaFechar));
const linhas = computed(() => filtrarLancamento(a.value?.lancamento?.linhas, { atrasados: atrasados.value, classe: classe.value }));
/** As linhas agrupadas por turma, para a tabela. */
const porTurma = computed(() => {
  const g = [];
  for (const l of linhas.value) {
    let t = g.find((x) => x.id === l.turma.id);
    if (!t) { t = { id: l.turma.id, designacao: l.turma.designacao, publicado: l.publicado, linhas: [] }; g.push(t); }
    t.linhas.push(l);
  }
  return g;
});
const professores = computed(() => atrasosPorProfessor(filtrarLancamento(a.value?.lancamento?.linhas, { classe: classe.value })));
const lembrete = (g) => ligacaoWhatsApp(g.telefoneNormalizado, mensagemProfessor(g, n.value, a.value?.lancamento?.prazo));
const pctLinha = (l) => (l.alunos ? Math.round((100 * l.comMedia) / l.alunos) : 0);

// ---- Publicar várias turmas de uma vez: as prontas (todas as notas lançadas), todas marcadas à partida
const prontas = computed(() => turmasProntas(a.value?.lancamento?.linhas, { classe: classe.value }));
const desmarcadas = ref(new Set());
const escolhidas = computed(() => prontas.value.filter((t) => !desmarcadas.value.has(t.id)));
function marcar(id, sim) {
  const s = new Set(desmarcadas.value);
  if (sim) s.delete(id); else s.add(id);
  desmarcadas.value = s;
}
// ---- Lembrete na app a todos os professores em atraso (aparece no Início de cada um, um por dia)
const comConta = computed(() => professores.value.filter((g) => g.nome));
const lembretes = useAccao();
async function avisarTodos() {
  const quantos = comConta.value.length;
  if (!quantos) return;
  if (!confirm(`Enviar um lembrete na app a ${quantos === 1 ? comConta.value[0].nome : `${quantos} professores`}? Cada um vê no Início as turmas e disciplinas que faltam no ${n.value}.º trimestre e o prazo.`)) return;
  const r = await lembretes.correr(() => recursoAcompanhamento.lembrarProfessores({ trimestre: n.value }, undefined, { fila: false }));
  if (r) lembretes.sucesso.value = textoLembretes(r);
}

const publicacao = useAccao();
async function publicarLote() {
  const lista = escolhidas.value;
  if (!lista.length) return;
  const quantas = lista.length === 1 ? `a turma ${lista[0].designacao}` : `${lista.length} turmas`;
  if (!confirm(`Publicar o ${n.value}.º trimestre de ${quantas}? Depois disso, os professores já não podem alterar as notas e os encarregados passam a vê-las no portal.`)) return;
  const nomes = Object.fromEntries(lista.map((t) => [t.id, t.designacao]));
  const r = await publicacao.correr(async () => {
    // Sem rede não fica na fila: quem publica precisa de saber já quais turmas ficaram publicadas
    const res = await pautas.publicarVariasTurmas(n.value, lista.map((t) => t.id), { fila: false });
    // Nenhuma publicada: mostra-se como erro, com o motivo de cada turma
    if (!res.publicadas.length) throw new Error(textoPublicacaoLote(res, nomes));
    return res;
  });
  if (r) publicacao.sucesso.value = textoPublicacaoLote(r, nomes);
  desmarcadas.value = new Set();
  pedido.executar();
}
// O aviso «Trimestre por publicar» do início abre aqui (?publicar=1): mostra logo a publicação em lote
watch(() => [a.value, q.value.publicar], async ([dados, p]) => {
  if (!dados || p !== '1') return;
  await nextTick();
  document.getElementById('publicar-lote')?.scrollIntoView({ block: 'start' });
}, { immediate: true });

// ---- Aproveitamento
const aproveitamento = computed(() => {
  const ap = a.value?.aproveitamento;
  if (!ap) return null;
  return { ...ap, classes: classe.value ? ap.classes.filter((k) => k.codigo === classe.value) : ap.classes };
});
const pdf = () => accao.correr(() => recursoAcompanhamento.aproveitamentoPdf(`aproveitamento-${n.value}-trimestre.pdf`, { trimestre: n.value }));

// ---- Em risco
const emRisco = computed(() => (a.value?.emRisco ?? []).filter((r) => !classe.value || r.classe === classe.value));
const riscoPorTurma = computed(() => {
  const g = [];
  for (const r of emRisco.value) {
    let t = g.find((x) => x.id === r.turma.id);
    if (!t) { t = { id: r.turma.id, designacao: r.turma.designacao, alunos: [] }; g.push(t); }
    t.alunos.push(r);
  }
  return g;
});

const CORES = { bom: 'bg-success', medio: 'bg-warning', fraco: 'bg-danger', neutro: 'bg-secondary' };
const TEXTO = { bom: 'text-success', medio: 'text-warning-emphasis', fraco: 'text-danger', neutro: 'text-body-secondary' };
</script>

<template>
  <div class="d-flex flex-wrap justify-content-between align-items-end gap-2 mb-3">
    <div>
      <h1 class="h4 mb-1">Acompanhamento pedagógico</h1>
      <p class="text-body-secondary mb-0">A escola toda num trimestre: o lançamento das notas, o aproveitamento e os alunos em risco.</p>
    </div>
    <div class="btn-group" role="group" aria-label="Trimestre">
      <button v-for="t in (a?.trimestres ?? [])" :key="t.numero" type="button" class="btn btn-sm"
              :class="t.numero === n ? 'btn-primary' : 'btn-outline-primary'" :aria-pressed="t.numero === n"
              :data-trimestre="t.numero" @click="escolherTrimestre(t.numero)">{{ t.numero }}.º trimestre</button>
    </div>
  </div>

  <EstadoPedido :carregando="pedido.carregando.value && !a" :erro="pedido.erro.value" :vazio="!!a && !a.anoLectivo"
                texto-vazio="Não há ano lectivo activo." @repetir="pedido.executar()">
    <template v-if="a?.anoLectivo">
      <ul class="nav nav-tabs separadores mb-3" role="tablist" aria-label="Acompanhamento">
        <li v-for="s in SEPARADORES" :key="s.id" class="nav-item" role="presentation">
          <button type="button" class="nav-link" :class="{ active: separador === s.id }" role="tab" :aria-selected="separador === s.id"
                  @click="mudar({ separador: s.id })">
            {{ s.texto }}
            <span v-if="s.id === 'lancamento' && a.lancamento.disciplinasEmAtraso" class="badge rounded-pill text-bg-warning">{{ a.lancamento.disciplinasEmAtraso }}</span>
            <span v-if="s.id === 'risco' && a.emRisco.length" class="badge rounded-pill text-bg-danger">{{ a.emRisco.length }}</span>
          </button>
        </li>
      </ul>

      <div class="d-flex flex-wrap gap-2 align-items-center mb-3">
        <label class="visually-hidden" for="ac-classe">Classe</label>
        <select id="ac-classe" class="form-select form-select-sm w-auto" :value="classe" @change="mudar({ classe: $event.target.value || undefined })">
          <option value="">Todas as classes</option>
          <option v-for="k in classes" :key="k.codigo" :value="k.codigo">{{ k.texto }}</option>
        </select>
        <template v-if="separador === 'lancamento'">
          <div class="btn-group btn-group-sm" role="group" aria-label="Vista">
            <button type="button" class="btn" :class="vista === 'turma' ? 'btn-secondary' : 'btn-outline-secondary'" @click="mudar({ vista: undefined })">Por turma</button>
            <button type="button" class="btn" :class="vista === 'professor' ? 'btn-secondary' : 'btn-outline-secondary'" @click="mudar({ vista: 'professor' })">Por professor</button>
          </div>
          <div v-if="vista === 'turma'" class="form-check form-switch mb-0 ms-1">
            <input id="ac-atrasados" class="form-check-input" type="checkbox" :checked="atrasados" @change="mudar({ todos: $event.target.checked ? undefined : '1' })" />
            <label class="form-check-label small" for="ac-atrasados">Só o que está em atraso</label>
          </div>
        </template>
        <button v-if="separador === 'aproveitamento'" type="button" class="btn btn-sm btn-primary d-inline-flex align-items-center gap-2 ms-auto"
                :disabled="accao.ocupado.value" @click="pdf">
          <IconeMenu nome="imprimir" :tamanho="16" />{{ accao.ocupado.value ? 'A preparar…' : 'Relatório em PDF' }}
        </button>
      </div>
      <MensagemAccao :erro="accao.erro.value" />

      <!-- Lançamento -->
      <section v-if="separador === 'lancamento'" aria-label="Lançamento das notas">
        <div class="indicadores mb-3">
          <div class="indicador">
            <span>Notas lançadas</span>
            <span class="valor" :class="TEXTO[nivelPercentagem(a.lancamento.percentagem)]">{{ a.lancamento.percentagem ?? 0 }} %</span>
            <div class="progress" role="progressbar" :aria-valuenow="a.lancamento.percentagem ?? 0" aria-valuemin="0" aria-valuemax="100" aria-label="Notas lançadas" style="height: 0.35rem">
              <div class="progress-bar" :class="CORES[nivelPercentagem(a.lancamento.percentagem)]" :style="{ width: `${a.lancamento.percentagem ?? 0}%` }"></div>
            </div>
          </div>
          <div class="indicador"><span>Disciplinas em atraso</span><span class="valor" :class="{ 'text-warning-emphasis': a.lancamento.disciplinasEmAtraso }" data-indicador="em-atraso">{{ a.lancamento.disciplinasEmAtraso }}</span></div>
          <div class="indicador"><span>Turmas que publicaram</span><span class="valor">{{ a.lancamento.turmasPublicadas }}/{{ a.lancamento.turmas }}</span></div>
          <div class="indicador"><span>Prazo</span><span class="valor prazo" :class="`prazo-${prazo.nivel}`">{{ prazo.texto || '—' }}</span></div>
        </div>

        <!-- Publicar várias turmas de uma vez -->
        <div v-if="prontas.length" id="publicar-lote" class="card shadow-sm border-primary-subtle mb-3" data-publicar-lote>
          <div class="card-body">
            <div class="d-flex flex-wrap align-items-center gap-2 mb-1">
              <h2 class="h6 mb-0 me-auto">{{ prontas.length === 1 ? '1 turma pronta' : `${prontas.length} turmas prontas` }} a publicar o {{ n }}.º trimestre</h2>
              <button type="button" class="btn btn-sm btn-primary" :disabled="!escolhidas.length || publicacao.ocupado.value" @click="publicarLote">
                {{ publicacao.ocupado.value ? 'A publicar…' : escolhidas.length === prontas.length && prontas.length > 1 ? 'Publicar todas' : `Publicar ${escolhidas.length}` }}
              </button>
            </div>
            <p class="small text-body-secondary mb-2">Todas as notas estão lançadas. Depois de publicar, os professores já não as podem alterar e os
              encarregados passam a vê-las no portal.</p>
            <div class="d-flex flex-wrap gap-3">
              <div v-for="t in prontas" :key="t.id" class="form-check mb-0">
                <input :id="`pl-${t.id}`" class="form-check-input" type="checkbox" :checked="!desmarcadas.has(t.id)" @change="marcar(t.id, $event.target.checked)" />
                <label class="form-check-label small" :for="`pl-${t.id}`">{{ t.designacao }}</label>
              </div>
            </div>
          </div>
        </div>
        <MensagemAccao :erro="publicacao.erro.value" :sucesso="publicacao.sucesso.value" />

        <template v-if="vista === 'turma'">
          <p v-if="!porTurma.length" class="alert alert-success mb-0">
            {{ atrasados ? 'Nada em atraso: todas as disciplinas têm as notas lançadas ou o trimestre publicado.' : 'Sem turmas com notas neste filtro.' }}
          </p>
          <div v-for="t in porTurma" :key="t.id" class="card shadow-sm mb-3" :data-turma="t.designacao">
            <div class="card-header d-flex flex-wrap justify-content-between align-items-center gap-2">
              <RouterLink :to="{ name: 'turma', params: { id: t.id } }" class="fw-bold text-decoration-none">{{ t.designacao }}</RouterLink>
              <span v-if="t.publicado" class="badge text-bg-primary">Publicado</span>
            </div>
            <div class="table-responsive">
              <table class="table table-sm align-middle mb-0">
                <thead><tr><th scope="col">Disciplina</th><th scope="col">Professor(a)</th><th scope="col" class="lancados">Lançadas</th><th scope="col" class="text-center">Em falta</th></tr></thead>
                <tbody>
                  <tr v-for="l in t.linhas" :key="l.disciplina.id">
                    <td><span class="fw-semibold">{{ l.disciplina.sigla }}</span> <span class="small text-body-secondary d-none d-md-inline">{{ l.disciplina.nome }}</span></td>
                    <td>
                      <template v-if="l.professor">{{ l.professor.nome }}</template>
                      <span v-else class="badge text-bg-danger">Sem professor</span>
                    </td>
                    <td class="lancados">
                      <div class="d-flex align-items-center gap-2">
                        <div class="progress flex-grow-1" style="height: 0.4rem" role="progressbar" :aria-valuenow="pctLinha(l)" aria-valuemin="0" aria-valuemax="100" :aria-label="`${l.disciplina.sigla}: lançadas`">
                          <div class="progress-bar" :class="l.emFalta ? 'bg-warning' : 'bg-success'" :style="{ width: `${pctLinha(l)}%` }"></div>
                        </div>
                        <span class="small text-nowrap">{{ l.comMedia }}/{{ l.alunos }}</span>
                      </div>
                    </td>
                    <td class="text-center" :class="{ 'fw-bold text-warning-emphasis': l.emFalta }">{{ l.emFalta || '✓' }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </template>

        <template v-else>
          <div v-if="comConta.length" class="d-flex flex-wrap align-items-center gap-2 mb-2" id="avisar-professores">
            <span class="small text-body-secondary me-auto">O lembrete na app aparece no Início de cada professor, com o que falta e o prazo.</span>
            <button type="button" class="btn btn-sm btn-primary" :disabled="lembretes.ocupado.value" @click="avisarTodos">
              {{ lembretes.ocupado.value ? 'A avisar…' : `Avisar todos na app (${comConta.length})` }}
            </button>
          </div>
          <MensagemAccao :erro="lembretes.erro.value" :sucesso="lembretes.sucesso.value" />
          <p v-if="!professores.length" class="alert alert-success mb-0">Nenhum professor com notas em atraso.</p>
          <ul v-else class="list-group shadow-sm">
            <li v-for="g in professores" :key="g.nome ?? 'sem'" class="list-group-item d-flex flex-wrap justify-content-between align-items-center gap-2" :data-professor="g.nome ?? 'sem professor'">
              <div class="min-w-0">
                <div class="fw-semibold">{{ g.nome ?? 'Disciplinas sem professor atribuído' }}</div>
                <div class="small text-body-secondary">{{ g.itens.map((i) => `${i.turma} – ${i.sigla} (${i.emFalta})`).join(' · ') }}</div>
              </div>
              <div class="d-flex align-items-center gap-2">
                <span class="badge text-bg-warning">{{ g.emFalta }} em falta</span>
                <a v-if="lembrete(g)" class="btn btn-sm btn-outline-success" :href="lembrete(g)" target="_blank" rel="noopener"
                   :aria-label="`Lembrar ${g.nome} por WhatsApp`">WhatsApp</a>
                <RouterLink v-else-if="!g.nome" class="btn btn-sm btn-outline-primary" :to="{ name: 'distribuicao', query: { sem: '1' } }">Atribuir</RouterLink>
                <span v-else class="small text-body-secondary">Sem telefone</span>
              </div>
            </li>
          </ul>
        </template>
      </section>

      <!-- Aproveitamento -->
      <section v-else-if="separador === 'aproveitamento' && aproveitamento" aria-label="Aproveitamento">
        <div class="indicadores mb-3">
          <div class="indicador">
            <span>Positivas na escola</span>
            <span class="valor" :class="TEXTO[nivelPercentagem(aproveitamento.escola.percentagem)]">{{ aproveitamento.escola.percentagem ?? '—' }}{{ aproveitamento.escola.percentagem === null ? '' : ' %' }}</span>
            <span>{{ aproveitamento.escola.positivas }} de {{ aproveitamento.escola.avaliados }} médias</span>
          </div>
          <div class="indicador mais-fracas">
            <span>Disciplinas com menos positivas</span>
            <ol class="mb-0 ps-3 small text-body">
              <li v-for="d in aproveitamento.maisFracas" :key="`${d.classe}-${d.id}`">{{ d.classe }} · {{ d.nome }}: <strong :class="TEXTO[nivelPercentagem(d.percentagem)]">{{ d.percentagem }} %</strong></li>
              <li v-if="!aproveitamento.maisFracas.length" class="list-unstyled">Todas com 100 % de positivas.</li>
            </ol>
          </div>
        </div>
        <p v-if="!aproveitamento.classes.length" class="text-body-secondary">Ainda não há médias trimestrais lançadas.</p>
        <div v-for="k in aproveitamento.classes" :key="k.codigo" class="card shadow-sm mb-3" :data-classe="k.codigo">
          <div class="card-header d-flex flex-wrap justify-content-between align-items-center gap-2">
            <span class="fw-bold">{{ k.designacao }} <span class="small fw-normal text-body-secondary">· {{ k.turmas }} turma{{ k.turmas === 1 ? '' : 's' }}</span></span>
            <span class="small">Positivas: <strong :class="TEXTO[nivelPercentagem(k.percentagem)]">{{ k.percentagem ?? '—' }}{{ k.percentagem === null ? '' : ' %' }}</strong> · média {{ nota1(k.media) }}</span>
          </div>
          <div class="table-responsive">
            <table class="table table-sm align-middle mb-0">
              <thead><tr><th scope="col">Disciplina</th><th scope="col" class="text-center d-none d-sm-table-cell">Notas</th><th scope="col" class="text-center">Positivas</th><th scope="col" class="barra">% positivas</th><th scope="col" class="text-center">Média</th></tr></thead>
              <tbody>
                <tr v-for="d in k.disciplinas" :key="d.id">
                  <td><span class="fw-semibold">{{ d.sigla }}</span> <span class="small text-body-secondary d-none d-md-inline">{{ d.nome }}</span></td>
                  <td class="text-center d-none d-sm-table-cell">{{ d.avaliados }}</td>
                  <td class="text-center">{{ d.positivas }}</td>
                  <td class="barra">
                    <div class="d-flex align-items-center gap-2">
                      <div class="progress flex-grow-1" style="height: 0.45rem" role="progressbar" :aria-valuenow="d.percentagem" aria-valuemin="0" aria-valuemax="100" :aria-label="`${d.sigla}: positivas`">
                        <div class="progress-bar" :class="CORES[nivelPercentagem(d.percentagem)]" :style="{ width: `${d.percentagem}%` }"></div>
                      </div>
                      <span class="small fw-semibold text-nowrap" :class="TEXTO[nivelPercentagem(d.percentagem)]">{{ d.percentagem }} %</span>
                    </div>
                  </td>
                  <td class="text-center" :class="{ 'text-danger fw-bold': d.media !== null && d.media < k.notaMinimaAprovacao }">{{ nota1(d.media) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
        <p class="small text-body-secondary">Médias trimestrais (MT) dos alunos com a matrícula activa. Verde: 75 % ou mais de positivas; amarelo: 50 % a 74 %; vermelho: menos de 50 %.</p>
      </section>

      <!-- Em risco -->
      <section v-else-if="separador === 'risco'" aria-label="Alunos em risco">
        <p class="small text-body-secondary">As regras de transição aplicadas às MT do {{ n }}.º trimestre e às faltas: é um alerta, não uma decisão.</p>
        <p v-if="!riscoPorTurma.length" class="alert alert-success mb-0">Nenhum aluno em risco{{ classe ? ' nesta classe' : '' }}.</p>
        <div v-for="t in riscoPorTurma" :key="t.id" class="card shadow-sm mb-3" :data-turma="t.designacao">
          <div class="card-header d-flex justify-content-between align-items-center gap-2">
            <RouterLink :to="{ name: 'turma', params: { id: t.id } }" class="fw-bold text-decoration-none">{{ t.designacao }}</RouterLink>
            <span class="badge text-bg-danger">{{ t.alunos.length }} em risco</span>
          </div>
          <ul class="list-group list-group-flush">
            <li v-for="r in t.alunos" :key="r.aluno.id" class="list-group-item">
              <RouterLink :to="{ name: 'aluno', params: { id: r.aluno.id } }" class="fw-semibold text-decoration-none">{{ r.aluno.nome }}</RouterLink>
              <span class="small text-body-secondary"> · {{ r.aluno.numeroProcesso }}</span>
              <div class="d-flex flex-wrap gap-1 mt-1">
                <span v-for="m in r.motivos" :key="m" class="badge rounded-pill motivo">{{ m }}</span>
              </div>
            </li>
          </ul>
        </div>
      </section>
    </template>
  </EstadoPedido>
</template>

<style scoped>
.separadores { flex-wrap: nowrap; overflow-x: auto; overflow-y: hidden; scrollbar-width: none; }
.separadores .nav-link { white-space: nowrap; display: inline-flex; align-items: center; gap: 0.4rem; }
.indicadores { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 0.5rem; }
.indicador {
  display: flex; flex-direction: column; gap: 0.15rem; padding: 0.6rem 0.8rem; border: 1px solid var(--ge-borda); border-radius: 0.75rem;
  background: var(--bs-body-bg); font-size: 0.8rem; color: var(--bs-secondary-color);
}
.indicador .valor { font-size: 1.4rem; font-weight: 800; line-height: 1.2; color: var(--bs-body-color); }
.indicador .valor.prazo { font-size: 1rem; padding-top: 0.25rem; }
.indicador .valor.text-success { color: var(--bs-success) !important; }
.indicador .valor.text-danger { color: var(--bs-danger) !important; }
.indicador .valor.text-warning-emphasis { color: var(--bs-warning-text-emphasis) !important; }
.indicador.mais-fracas { grid-column: span 3; }
.prazo-breve, .prazo-urgente { color: var(--bs-warning-text-emphasis) !important; }
.prazo-urgente { color: var(--bs-danger) !important; }
.prazo-fechado { color: var(--bs-secondary-color) !important; }
.lancados { min-width: 9rem; width: 30%; }
.barra { min-width: 9rem; width: 35%; }
.motivo { background: var(--bs-danger-bg-subtle); color: var(--bs-danger-text-emphasis); font-weight: 600; white-space: normal; text-align: left; }
@media (max-width: 767.98px) {
  .indicadores { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .indicador.mais-fracas { grid-column: span 2; }
}
@media (max-width: 575.98px) {
  .separadores .nav-item { flex: 1 1 auto; }
  .separadores .nav-link { width: 100%; justify-content: center; padding-inline: 0.4rem; font-size: 0.85rem; }
  .lancados, .barra { min-width: 6rem; }
}
</style>
