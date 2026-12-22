<script setup>
import { computed, ref, watch } from 'vue';
import { classes as recursoClasses, cursos as recursoCursos, disciplinas as recursoDisciplinas, planosCurriculares } from '@/api/recursos/estrutura.js';
import { cursosDoCatalogo, disciplinasDoCatalogo, grelhaDoCatalogo, gravarPlanoDoCatalogo } from '@/api/recursos/catalogo.js';
import { usePedido, useAccao } from '@/composables/usePedido.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';
import BotaoApagar from '@/components/BotaoApagar.vue';
import { COMPONENTES, COMPONENTES_RAMO } from '@/util/certificados.js';
import { classeComCurso } from '@/util/cursos.js';
import {
  avisosDoPlano, corpoDaEscola, corpoDoCatalogo, cursosDoCatalogoParaClasse, diferenteDoCatalogo, estadoDasLinhas, gruposPorComponente,
  juntarDisciplina, linhasDoPlano, reporLinha, retiradasDoPlano, retirarLinha, totalSemanal,
} from '@/util/planoCurricular.js';

const classes = usePedido(() => recursoClasses.listar(), { inicial: [] });
const cursos = usePedido(() => recursoCursos.listar(), { inicial: [] });
const disciplinas = usePedido(() => recursoDisciplinas.listar(), { inicial: [] });
const catalogo = usePedido(() => cursosDoCatalogo(), { inicial: [] });
const catalogoDisciplinas = usePedido(() => disciplinasDoCatalogo(), { inicial: [], imediato: false });
const accao = useAccao();

// A 13.ª também tem plano (Projecto Tecnológico e estágio); só a Iniciação, descritiva, fica de fora
const classesComPlano = computed(() => classes.dados.value.filter((c) => !c.avaliacaoQualitativa));
const classeId = ref('');
// O que está escolhido: «cat:<código>» (curso do catálogo), «esc:<id>» (curso da escola sem catálogo) ou «escola» (sem curso, à mão)
const escolha = ref('');
const classe = computed(() => classes.dados.value.find((c) => c.id === classeId.value));
const precisaCurso = computed(() => classeComCurso(classe.value));
const componentes = computed(() => (precisaCurso.value ? COMPONENTES_RAMO[classe.value?.ramo] ?? [] : []));

const normalizar = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const gruposCatalogo = computed(() => cursosDoCatalogoParaClasse(catalogo.dados.value, classe.value)
  .map((g) => ({ ...g, cursos: g.cursos.filter((c) => c.comCurso === precisaCurso.value) }))
  .filter((g) => g.cursos.length));
// Cursos que a escola criou à mão e que não estão no catálogo (os do catálogo aparecem nos grupos acima)
const cursosSoDaEscola = computed(() => {
  const nomes = new Set(gruposCatalogo.value.flatMap((g) => g.cursos.map((c) => normalizar(c.nome))));
  return cursos.dados.value.filter((c) => c.ramo === classe.value?.ramo && !c.catalogoCurso && !nomes.has(normalizar(c.nome)));
});
const cursoDoCatalogo = computed(() => (escolha.value.startsWith('cat:')
  ? catalogo.dados.value.find((c) => c.codigo === escolha.value.slice(4)) : null));

const grelha = ref(null);
const plano = ref(null);
const cursoDaEscola = ref(null);
const linhas = ref([]);
// O estado gravado, para avisar quando há alterações por gravar
const inicial = ref('');
const carregando = ref(false);
const erro = ref(null);
const pronto = computed(() => Boolean(classeId.value && escolha.value));

async function carregar() {
  grelha.value = null;
  plano.value = null;
  cursoDaEscola.value = null;
  linhas.value = [];
  if (!pronto.value) return;
  carregando.value = true;
  erro.value = null;
  try {
    if (cursoDoCatalogo.value) {
      grelha.value = await grelhaDoCatalogo(cursoDoCatalogo.value.codigo, classe.value.codigo);
      cursoDaEscola.value = grelha.value.cursoDaEscola;
    } else if (escolha.value.startsWith('esc:')) {
      cursoDaEscola.value = escolha.value.slice(4);
    }
    const lista = await planosCurriculares.listar({ classe: classeId.value, curso: cursoDaEscola.value || undefined });
    // Sem curso, a API devolve todos os planos da classe; escolhemos o que não tem curso
    plano.value = lista.find((p) => (p.curso ?? null) === (cursoDaEscola.value ?? null)) ?? null;
    linhas.value = linhasDoPlano({ grelha: grelha.value, plano: plano.value, disciplinasEscola: disciplinas.dados.value });
    inicial.value = estadoDasLinhas(linhas.value);
  } catch (e) {
    erro.value = e;
  } finally {
    carregando.value = false;
  }
}
// Sem curso e sem plano do catálogo para a classe, fica logo a escolha das disciplinas da escola (como antes)
watch(classeId, () => { escolha.value = !precisaCurso.value && !gruposCatalogo.value.length ? 'escola' : ''; carregar(); });
watch(escolha, carregar);

// Na tabela só ficam as disciplinas do plano; as retiradas voltam pela lista «Juntar disciplina»
const noPlano = computed(() => linhas.value.filter((l) => l.incluida));
const grupos = computed(() => gruposPorComponente(noPlano.value));
const porGravar = computed(() => pronto.value && !carregando.value && estadoDasLinhas(linhas.value) !== inicial.value);
const total = computed(() => totalSemanal(linhas.value));
const avisos = computed(() => avisosDoPlano({ linhas: linhas.value, classe: classe.value, grelha: grelha.value }));
const nomeDoGrupo = (c) => (c === 'sem' ? (componentes.value.length ? 'Sem componente' : 'Disciplinas') : `Componente ${COMPONENTES[c]}`);

// Juntar uma disciplina: uma que se retirou, outra da escola, uma do catálogo nacional ou uma nova
const outraEscolhida = ref('');
const nova = ref({ nome: '', sigla: '' });
watch(grelha, (g) => { if (g && !catalogoDisciplinas.dados.value.length) catalogoDisciplinas.executar(); });
const retiradas = computed(() => linhas.value.filter((l) => !l.incluida));
const outrasDaEscola = computed(() => disciplinas.dados.value.filter((d) => !linhas.value.some((l) => l.disciplina === d.id)));
const outrasDoCatalogo = computed(() => {
  if (!grelha.value) return [];
  const nomesEscola = new Set(disciplinas.dados.value.map((d) => normalizar(d.nome)));
  return catalogoDisciplinas.dados.value.filter((d) => !linhas.value.some((l) => l.catalogo === d.codigo)
    && !disciplinas.dados.value.some((e) => e.catalogoDisciplina === d.codigo) && !nomesEscola.has(normalizar(d.nome)));
});
function juntar() {
  const [tipo, ...resto] = outraEscolhida.value.split(':');
  const valor = resto.join(':');
  if (tipo === 'l') {
    linhas.value = reporLinha(linhas.value, valor);
  } else if (tipo === 'e') {
    const d = disciplinas.dados.value.find((x) => x.id === valor);
    if (d) linhas.value = juntarDisciplina(linhas.value, { disciplina: d.id, nome: d.nome, sigla: d.sigla });
  } else if (tipo === 'c') {
    const d = catalogoDisciplinas.dados.value.find((x) => x.codigo === valor);
    if (d) linhas.value = juntarDisciplina(linhas.value, { catalogo: d.codigo, nome: d.nome, sigla: d.sigla });
  }
  outraEscolhida.value = '';
}
function retirar(l) { linhas.value = retirarLinha(linhas.value, l.chave); }
// Uma disciplina que a escola ainda não tem: criada já (fica em «Cursos e disciplinas») e junta ao plano
async function criarEJuntar() {
  const d = await accao.correr(() => recursoDisciplinas.criar({ nome: nova.value.nome.trim(), sigla: nova.value.sigla.trim() }),
    'Disciplina criada e junta ao plano. Grave o plano para a guardar nele.');
  if (!d) return;
  await disciplinas.executar();
  linhas.value = juntarDisciplina(linhas.value, { disciplina: d.id, nome: d.nome, sigla: d.sigla });
  nova.value = { nome: '', sigla: '' };
  outraEscolhida.value = '';
}

async function gravar() {
  const saem = retiradasDoPlano(plano.value, linhas.value);
  if (saem.length && !confirm(`Retirar do plano: ${saem.join(', ')}.\n\nNas turmas desta classe, estas disciplinas deixam de aparecer `
    + 'nas pautas e no lançamento de notas. As notas já lançadas não se apagam e voltam se juntar a disciplina de novo.')) return;
  const comComponente = componentes.value.length > 0;
  let r;
  if (cursoDoCatalogo.value) {
    r = await accao.correr(() => gravarPlanoDoCatalogo(corpoDoCatalogo({
      classe: classeId.value, catalogoCurso: cursoDoCatalogo.value.codigo, linhas: linhas.value, comComponente,
    })), 'Plano curricular gravado.');
    // O curso e as disciplinas que faltavam foram criados na escola
    if (r) { cursos.executar(); catalogo.executar(); await disciplinas.executar(); }
  } else {
    const escolhidas = corpoDaEscola(linhas.value, comComponente);
    r = await accao.correr(() => (plano.value
      ? planosCurriculares.gravar(plano.value.id, { disciplinas: escolhidas })
      : planosCurriculares.criar({ classe: classeId.value, curso: cursoDaEscola.value || undefined, disciplinas: escolhidas })),
    'Plano curricular gravado.');
  }
  if (r) carregar();
}
async function apagar() {
  await accao.correr(() => planosCurriculares.apagar(plano.value.id), 'Plano curricular apagado.');
  if (!accao.erro.value) carregar();
}
</script>

<template>
  <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />
  <div class="row g-2 mb-3">
    <div class="col-md-4">
      <label class="form-label" for="p-classe">Classe</label>
      <select id="p-classe" v-model="classeId" class="form-select">
        <option value="" disabled>Escolha a classe</option>
        <option v-for="c in classesComPlano" :key="c.id" :value="c.id">{{ c.designacao }}</option>
      </select>
    </div>
    <div v-if="classe" class="col-md-6">
      <label class="form-label" for="p-curso">{{ precisaCurso ? 'Curso' : 'Plano' }}</label>
      <select id="p-curso" v-model="escolha" class="form-select">
        <option value="" disabled>{{ precisaCurso ? 'Escolha o curso' : 'Escolha o plano' }}</option>
        <optgroup v-for="g in gruposCatalogo" :key="g.area" :label="g.area">
          <option v-for="c in g.cursos" :key="c.codigo" :value="`cat:${c.codigo}`">
            {{ c.nome }}{{ c.cursoDaEscola ? ' (já na escola)' : '' }}
          </option>
        </optgroup>
        <optgroup v-if="precisaCurso && cursosSoDaEscola.length" label="Cursos criados pela escola">
          <option v-for="c in cursosSoDaEscola" :key="c.id" :value="`esc:${c.id}`">{{ c.nome }}</option>
        </optgroup>
        <option v-if="!precisaCurso" value="escola">Escolher as disciplinas da escola, sem catálogo</option>
      </select>
      <div v-if="precisaCurso" class="form-text">Os cursos do catálogo nacional trazem as disciplinas e os tempos da grelha.
        Os que a escola ainda não tem são criados ao gravar.</div>
    </div>
  </div>

  <EstadoPedido v-if="pronto" :carregando="carregando" :erro="erro" @repetir="carregar">
    <form class="card shadow-sm" @submit.prevent="gravar">
      <div class="card-header small">
        <div v-if="grelha" class="mb-1">
          <span v-if="grelha.fonte.oficial" class="badge text-bg-success me-1">Fonte oficial</span>
          <span v-else class="badge text-bg-warning me-1"
                title="A grelha vem de uma cópia de um documento do MED ou de um folheto, não de uma publicação oficial">Fonte não oficial</span>
          <a :href="grelha.fonte.url" target="_blank" rel="noopener noreferrer">{{ grelha.fonte.titulo }}</a>
          <span v-if="grelha.fonte.nota" class="text-body-secondary"> · {{ grelha.fonte.nota }}</span>
        </div>
        {{ plano ? 'Plano gravado.' : grelha ? 'Ainda não há plano: as disciplinas da grelha já estão na lista.'
          : 'Ainda não há plano.' }}
        Retire uma disciplina com <strong>Retirar</strong>; junte outra em <strong>Juntar disciplina</strong>, por baixo da lista. As
        mudanças só ficam depois de <strong>Gravar plano</strong>.
        As <strong>disciplinas-chave</strong> impedem a transição se tiverem negativa.
        <template v-if="componentes.length"> O <strong>componente de formação</strong> agrupa as disciplinas no certificado.</template>
      </div>
      <div v-if="avisos.length" class="alert alert-warning small rounded-0 mb-0 py-2">
        <ul class="mb-0 ps-3"><li v-for="a in avisos" :key="a">{{ a }}</li></ul>
      </div>
      <div class="table-responsive">
        <table class="table table-sm mb-0 align-middle">
          <thead><tr><th>Disciplina ({{ noPlano.length }})</th><th v-if="componentes.length">Componente de formação</th>
            <th title="Tempos lectivos por semana">Tempos</th><th>Chave</th><th><span class="visually-hidden">Retirar</span></th></tr></thead>
          <tbody v-if="!noPlano.length">
            <tr><td :colspan="componentes.length ? 5 : 4" class="text-body-secondary small py-3">Ainda não há disciplinas no plano. Junte-as abaixo.</td></tr>
          </tbody>
          <tbody v-for="g in grupos" :key="g.componente">
            <tr class="table-light"><th :colspan="componentes.length ? 5 : 4" class="small text-body-secondary">{{ nomeDoGrupo(g.componente) }}</th></tr>
            <tr v-for="l in g.linhas" :key="l.chave">
              <td>
                {{ l.nome }} <span class="text-body-secondary small">({{ l.sigla }})</span>
                <span v-if="grelha && l.foraDaGrelha" class="badge text-bg-light border ms-1">Fora da grelha</span>
                <span v-else-if="grelha && diferenteDoCatalogo(l)" class="badge text-bg-light border ms-1"
                      :title="l.cargaCatalogo ? `Na grelha: ${l.cargaCatalogo} tempos` : 'Na grelha'">Diferente da grelha</span>
                <span v-if="grelha && l.incluida && !l.disciplina" class="badge text-bg-info ms-1" title="A disciplina é criada na escola ao gravar">Nova</span>
              </td>
              <td v-if="componentes.length">
                <select v-model="l.componente" class="form-select form-select-sm" :aria-label="`Componente de formação de ${l.nome}`">
                  <option value="">—</option>
                  <option v-for="c in componentes" :key="c" :value="c">{{ COMPONENTES[c] }}</option>
                </select>
              </td>
              <td style="max-width: 6rem">
                <input v-model.number="l.carga" class="form-control form-control-sm" type="number" min="1" max="20"
                       :aria-label="`Tempos semanais de ${l.nome}`" />
              </td>
              <td><input v-model="l.chaveDisciplina" class="form-check-input" type="checkbox" :aria-label="`${l.nome} é disciplina-chave`" /></td>
              <td class="text-end"><button type="button" class="btn btn-outline-danger btn-sm" :aria-label="`Retirar ${l.nome} do plano`"
                                           @click="retirar(l)">Retirar</button></td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="card-body border-top py-2 small">
        <strong>Total: {{ total }} tempos por semana</strong>
        <label class="form-label d-block fw-semibold mt-3 mb-1" for="p-juntar">Juntar disciplina</label>
        <div class="d-flex gap-2">
          <select id="p-juntar" v-model="outraEscolhida" class="form-select form-select-sm">
            <option value="" disabled>Escolha a disciplina a juntar ao plano</option>
            <optgroup v-if="retiradas.length" :label="grelha ? 'Da grelha, fora do plano' : 'Disciplinas da escola'">
              <option v-for="l in retiradas" :key="l.chave" :value="`l:${l.chave}`">{{ l.nome }} ({{ l.sigla }})</option>
            </optgroup>
            <optgroup v-if="outrasDaEscola.length" label="Outras disciplinas da escola">
              <option v-for="d in outrasDaEscola" :key="d.id" :value="`e:${d.id}`">{{ d.nome }} ({{ d.sigla }})</option>
            </optgroup>
            <optgroup v-if="outrasDoCatalogo.length" label="Outras do catálogo nacional">
              <option v-for="d in outrasDoCatalogo" :key="d.codigo" :value="`c:${d.codigo}`">{{ d.nome }}</option>
            </optgroup>
            <option value="nova">Nova disciplina…</option>
          </select>
          <button v-if="outraEscolhida !== 'nova'" type="button" class="btn btn-outline-primary btn-sm" :disabled="!outraEscolhida" @click="juntar">Juntar</button>
        </div>
        <div v-if="outraEscolhida === 'nova'" class="row g-2 mt-1 align-items-end">
          <div class="col-sm-6"><label class="form-label mb-0" for="p-nova-nome">Nome da disciplina</label>
            <input id="p-nova-nome" v-model="nova.nome" class="form-control form-control-sm" maxlength="200" /></div>
          <div class="col-sm-3"><label class="form-label mb-0" for="p-nova-sigla">Sigla</label>
            <input id="p-nova-sigla" v-model="nova.sigla" class="form-control form-control-sm" maxlength="10" /></div>
          <div class="col-sm-3"><button type="button" class="btn btn-outline-primary btn-sm w-100"
            :disabled="accao.ocupado.value || nova.nome.trim().length < 2 || !nova.sigla.trim()" @click="criarEJuntar">Criar e juntar</button></div>
        </div>
      </div>
      <div class="card-footer d-flex justify-content-between gap-2">
        <div class="d-flex align-items-center gap-2">
          <button type="submit" class="btn btn-primary" :disabled="accao.ocupado.value || !noPlano.length">Gravar plano</button>
          <span v-if="porGravar" class="badge text-bg-warning">Há alterações por gravar</span>
        </div>
        <BotaoApagar v-if="plano" texto :nome="`o plano curricular de ${classe?.designacao ?? 'esta classe'}`"
                     aviso="Só é possível se ainda não houver turmas desta classe (e curso)." :desactivado="accao.ocupado.value" @apagar="apagar" />
      </div>
    </form>
  </EstadoPedido>
</template>
