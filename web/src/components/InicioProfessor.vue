<script setup>
import { computed, ref } from 'vue';
import { inicio, professores as recursoProfessores } from '@/api/recursos/academico.js';
import { usePedido } from '@/composables/usePedido.js';
import { corDisciplina, iniciais, primeiroNome } from '@/util/disciplinas.js';
import { rascunhosDe } from '@/util/rascunhoNotas.js';
import { useAutenticacao } from '@/stores/autenticacao.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import IconeMenu from '@/components/IconeMenu.vue';
import CartaoDireccaoTurma from '@/components/CartaoDireccaoTurma.vue';
import ComunicadosEquipa from '@/components/ComunicadosEquipa.vue';
import QuadroHonra from '@/components/QuadroHonra.vue';
import { vOnda } from '@/directivas/onda.js';
import { useLogotipo } from '@/composables/useLogotipo.js';

// Início do professor: quem é, os números do ano, atalhos e as disciplinas que lecciona.
const area = usePedido(() => recursoProfessores.eu());
const a = computed(() => area.dados.value);

// Lembretes da direcção (notas em falta): ficam no topo até o professor os marcar como lidos
const avisosEquipa = usePedido(() => inicio.avisosEquipa(), { inicial: { naoLidos: 0, avisos: [] } });
const lembretes = computed(() => (avisosEquipa.dados.value?.avisos ?? []).filter((x) => !x.lido));
const quando = (iso) => new Date(iso).toLocaleDateString('pt-PT', { day: 'numeric', month: 'long' });
async function marcarLido(aviso) {
  try {
    avisosEquipa.dados.value = await inicio.marcarAvisosLidos({ avisos: [aviso.id] }, undefined, { fila: false });
  } catch { /* sem rede: o lembrete continua visível e pode marcar-se depois */ }
}

/** Um cartão por disciplina leccionada em cada turma. */
const aulas = computed(() => (a.value?.turmas ?? []).flatMap((t) => t.disciplinas.map((d) => ({ turma: t, disciplina: d }))));
const dirigidas = computed(() => (a.value?.turmas ?? []).filter((t) => t.ehDirectorTurma));

const secaoDisciplinas = ref(null);
const destacar = ref(false);
/** «Presenças» leva às disciplinas, onde se escolhe a turma. */
function irParaDisciplinas() {
  secaoDisciplinas.value?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  destacar.value = false;
  requestAnimationFrame(() => { destacar.value = true; });
}

const atalhos = computed(() => [
  { chave: 'notas', titulo: 'Lançar notas', texto: 'Escolher a turma e lançar', cor: 'disc-cor-0', to: { name: 'lancar-notas' } },
  { chave: 'presencas', titulo: 'Presenças', texto: 'Marcar faltas da aula', cor: 'disc-cor-2', accao: irParaDisciplinas },
  { chave: 'mapa-geral', titulo: 'Mapa geral', texto: 'Todas as suas notas numa turma', cor: 'disc-cor-1', to: { name: 'mapa-geral' } },
  ...(dirigidas.value.length
    ? [{ chave: 'conselho', titulo: 'Direcção de turma', texto: 'Notas, faltas, alunos e conselho', cor: 'disc-cor-4', to: { name: 'direccao-turma' } }]
    : []),
  { chave: 'perfil', titulo: 'Perfil', texto: 'Os seus dados e palavra-passe', cor: 'disc-cor-3', to: { name: 'perfil' } },
]);

// O que falta lançar no trimestre aberto, com o prazo (data de fecho do trimestre)
const porLancar = computed(() => (a.value?.pendentes ?? []).filter((p) => p.emFalta > 0)
  .sort((x, y) => x.fecha.localeCompare(y.fecha) || y.emFalta - x.emFalta));
const temTrimestreAberto = computed(() => (a.value?.pendentes ?? []).length > 0);
/** Notas lançadas neste aparelho que ainda não chegaram ao servidor (sem rede, página fechada...). */
const auth = useAutenticacao();
const { imagem: logotipo } = useLogotipo();
const porEnviar = rascunhosDe(auth.utilizador?.id).filter((r) => r.rotulo?.turmaId);
function prazo(fecha) {
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  const dias = Math.round((new Date(`${fecha}T00:00:00`) - hoje) / 86_400_000);
  const [, m, d] = fecha.split('-');
  if (dias < 0) return { texto: 'Prazo terminou', nivel: 'urgente' };
  if (dias === 0) return { texto: 'Fecha hoje', nivel: 'urgente' };
  if (dias === 1) return { texto: 'Fecha amanhã', nivel: 'urgente' };
  return { texto: `Fecha daqui a ${dias} dias (${d}/${m})`, nivel: dias <= 7 ? 'breve' : 'normal' };
}

const linkNotas = (x) => (x.turma.avaliacao === 'descritiva'
  ? { name: 'descritiva', params: { id: x.turma.id } }
  : { name: 'lancar-notas', query: { turma: x.turma.id, disciplina: x.disciplina.id } });
</script>

<template>
  <EstadoPedido :carregando="area.carregando.value" :erro="area.erro.value" @repetir="area.executar()">
    <template v-if="a">
      <!-- Quem sou -->
      <section class="cartao-azul mb-4">
        <div class="d-flex flex-wrap align-items-center gap-3 position-relative" style="z-index: 1">
          <!-- Com logótipo, a escola aparece aqui; sem ele, as iniciais de quem entrou -->
          <span v-if="logotipo" class="avatar-grande avatar-logotipo"><img :src="logotipo" :alt="`Logótipo de ${a.escola?.nome ?? 'escola'}`" /></span>
          <span v-else class="avatar-grande" aria-hidden="true">{{ iniciais(a.nome) }}</span>
          <div class="flex-grow-1 min-w-0">
            <p class="texto-suave small mb-1">Professor(a)<template v-if="a.escola"> · {{ a.escola.nome }}</template></p>
            <h1 class="h3 mb-2">Olá, {{ primeiroNome(a.nome) }}</h1>
            <div class="d-flex flex-wrap gap-2">
              <span v-if="a.numeroAgente" class="etiqueta-clara">N.º de agente {{ a.numeroAgente }}</span>
              <span v-if="dirigidas.length" class="etiqueta-clara">Director(a) de turma</span>
            </div>
          </div>
          <dl class="numeros mb-0">
            <div><dt>Turmas</dt><dd>{{ a.totais.turmas }}</dd></div>
            <div><dt>Disciplinas</dt><dd>{{ a.totais.disciplinas }}</dd></div>
            <div><dt>Alunos</dt><dd>{{ a.totais.alunos }}</dd></div>
          </dl>
        </div>
      </section>

      <!-- Lembrete da direcção: notas em falta, até ser marcado como lido -->
      <section v-for="l in lembretes" :key="l.id" class="lembrete-direccao alert alert-warning mb-4" role="status" :data-aviso="l.id">
        <div class="d-flex flex-wrap align-items-start gap-2">
          <div class="flex-grow-1 min-w-0">
            <h2 class="h6 mb-1">Lembrete da direcção · {{ l.titulo }}</h2>
            <p class="mb-1">{{ l.mensagem }}</p>
            <p class="small mb-0 text-body-secondary">Enviado<template v-if="l.enviadoPor"> por {{ l.enviadoPor }}</template> a {{ quando(l.criadoEm) }}.</p>
          </div>
          <div class="d-flex flex-wrap gap-2">
            <RouterLink class="btn btn-sm btn-primary" :to="{ name: 'lancar-notas' }">Lançar notas</RouterLink>
            <button type="button" class="btn btn-sm btn-outline-dark" @click="marcarLido(l)">Marcar como lido</button>
          </div>
        </div>
      </section>

      <!-- Comunicados livres da direcção (escola inteira) -->
      <ComunicadosEquipa />

      <div v-if="!a.temFicha" class="alert alert-warning">
        A sua ficha de professor ainda não foi criada. Peça à direcção da escola para a registar e atribuir as disciplinas.
      </div>

      <!-- O que falta lançar -->
      <section v-if="temTrimestreAberto || porEnviar.length" class="mb-4" aria-labelledby="titulo-falta">
        <h2 id="titulo-falta" class="h5 mb-3">O que falta lançar</h2>
        <ul v-if="porEnviar.length" class="lista-falta list-unstyled mb-2">
          <li v-for="r in porEnviar" :key="r.chave">
            <RouterLink v-onda class="item-falta por-enviar"
                        :to="{ name: 'lancar-notas', query: { turma: r.rotulo.turmaId, disciplina: r.rotulo.disciplinaId, trimestre: r.rotulo.trimestre } }">
              <span class="sigla-disciplina" :class="corDisciplina(r.rotulo.sigla ?? '')" aria-hidden="true">{{ r.rotulo.sigla }}</span>
              <span class="min-w-0 flex-grow-1">
                <span class="d-block fw-semibold text-truncate">Por enviar: {{ r.rotulo.disciplina }} · {{ r.rotulo.turma }}</span>
                <span class="d-block small text-body-secondary">
                  Notas de {{ r.alunos }} {{ r.alunos === 1 ? 'aluno' : 'alunos' }} guardadas só neste aparelho · {{ r.rotulo.trimestre }}.º trimestre
                </span>
              </span>
              <span class="prazo urgente">Abrir e gravar</span>
            </RouterLink>
          </li>
        </ul>
        <div v-if="temTrimestreAberto && porLancar.length === 0" class="tudo-lancado">
          <span class="tudo-icone" aria-hidden="true">✓</span>
          <span><strong>Tudo lançado.</strong> Todos os alunos já têm a média do trimestre.</span>
        </div>
        <ul v-else-if="porLancar.length" class="lista-falta list-unstyled mb-0">
          <li v-for="p in porLancar" :key="p.turma.id + p.disciplina.id + p.trimestre">
            <RouterLink v-onda class="item-falta"
                        :to="{ name: 'lancar-notas', query: { turma: p.turma.id, disciplina: p.disciplina.id, trimestre: p.trimestre } }">
              <span class="sigla-disciplina" :class="corDisciplina(p.disciplina.sigla)" aria-hidden="true">{{ p.disciplina.sigla }}</span>
              <span class="min-w-0 flex-grow-1">
                <span class="d-block fw-semibold text-truncate">{{ p.disciplina.nome }} · {{ p.turma.designacao }}</span>
                <span class="d-block small text-body-secondary">
                  Faltam {{ p.emFalta }} de {{ p.alunos }} alunos · {{ p.trimestre }}.º trimestre
                </span>
                <span class="barra-falta" aria-hidden="true"><span :style="{ width: `${(p.comMedia / p.alunos) * 100}%` }" /></span>
              </span>
              <span class="prazo" :class="prazo(p.fecha).nivel">{{ prazo(p.fecha).texto }}</span>
            </RouterLink>
          </li>
        </ul>
      </section>

      <!-- Acesso rápido -->
      <!-- Turmas que dirige: o essencial do painel da direcção de turma -->
      <section v-if="dirigidas.length" class="mb-4" aria-labelledby="titulo-dt">
        <h2 id="titulo-dt" class="h5 mb-3">Direcção de turma</h2>
        <div class="row g-3">
          <div v-for="t in dirigidas" :key="t.id" class="col-12 col-md-6">
            <CartaoDireccaoTurma :turma="t" />
          </div>
        </div>
      </section>

      <!-- Quadro de honra das turmas onde lecciona ou que dirige -->
      <QuadroHonra v-if="a.turmas?.length" url="/quadro-honra" ambito="Os melhores alunos das suas turmas" class="mb-4" />

      <h2 class="h5 mb-3">Acesso rápido</h2>
      <div class="atalhos mb-4">
        <component :is="t.to ? 'RouterLink' : 'button'" v-for="t in atalhos" :key="t.chave" v-onda
                   :to="t.to" :type="t.to ? undefined : 'button'" class="atalho" @click="t.accao?.()">
          <span class="atalho-icone" :class="t.cor"><IconeMenu :nome="t.chave" :tamanho="22" /></span>
          <span class="atalho-titulo">{{ t.titulo }}</span>
          <span class="atalho-texto">{{ t.texto }}</span>
        </component>
      </div>

      <!-- As minhas disciplinas -->
      <section ref="secaoDisciplinas" class="secao-disciplinas mb-4" :class="{ destacar }" @animationend="destacar = false">
        <div class="d-flex justify-content-between align-items-baseline mb-3">
          <h2 class="h5 mb-0">As minhas disciplinas</h2>
          <span class="small text-body-secondary">Ano lectivo activo</span>
        </div>
        <div v-if="aulas.length === 0" class="vazio text-body-secondary small">
          Ainda não tem disciplinas atribuídas neste ano lectivo.
        </div>
        <div v-else class="row g-3">
          <div v-for="x in aulas" :key="x.turma.id + x.disciplina.id" class="col-12 col-md-6 col-xxl-4">
            <article class="card h-100 cartao-disciplina">
              <div class="card-body d-flex gap-3">
                <span class="sigla-disciplina" :class="corDisciplina(x.disciplina.sigla)" aria-hidden="true">{{ x.disciplina.sigla }}</span>
                <div class="min-w-0">
                  <h3 class="h6 mb-1 text-truncate" :title="x.disciplina.nome">{{ x.disciplina.nome }}</h3>
                  <RouterLink :to="{ name: 'turma', params: { id: x.turma.id } }" class="fw-medium">{{ x.turma.designacao }}</RouterLink>
                  <div class="small text-body-secondary">{{ x.turma.totalAlunos }} alunos</div>
                </div>
              </div>
              <div class="card-footer bg-transparent d-flex gap-2">
                <RouterLink class="btn btn-sm btn-primary flex-fill" :to="linkNotas(x)">
                  {{ x.turma.avaliacao === 'descritiva' ? 'Avaliação descritiva' : 'Lançar notas' }}
                </RouterLink>
                <RouterLink class="btn btn-sm btn-outline-primary flex-fill"
                            :to="{ name: 'faltas', params: { id: x.turma.id }, query: { disciplina: x.disciplina.id } }">Faltas</RouterLink>
              </div>
            </article>
          </div>
        </div>
      </section>

    </template>
  </EstadoPedido>
</template>

<style scoped>
.min-w-0 { min-width: 0; }
.cartao-disciplina { transition: box-shadow 0.15s ease, border-color 0.15s ease; }
.cartao-disciplina:hover { border-color: var(--bs-primary-border-subtle); box-shadow: 0 6px 18px rgba(16, 35, 58, 0.07); }
.vazio { padding: 1.25rem; border: 1px dashed var(--bs-border-color); border-radius: 0.875rem; text-align: center; }

.secao-disciplinas { scroll-margin-top: 1rem; border-radius: 1rem; }
.secao-disciplinas.destacar { animation: realce 1.4s ease; }
@keyframes realce {
  0%, 100% { box-shadow: 0 0 0 0 rgba(251, 188, 5, 0); }
  25% { box-shadow: 0 0 0 6px rgba(251, 188, 5, 0.45); }
}
.lista-falta { display: grid; gap: 0.5rem; }
.item-falta {
  display: flex; align-items: center; gap: 0.85rem; padding: 0.75rem 1rem; border-radius: 0.875rem;
  background: var(--bs-body-bg); border: 1px solid var(--ge-borda); color: var(--bs-body-color); text-decoration: none;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}
.item-falta.por-enviar { border-color: var(--bs-danger-border-subtle); }
.item-falta:hover { border-color: var(--bs-primary-border-subtle); box-shadow: 0 6px 18px rgba(16, 35, 58, 0.07); }
.barra-falta { display: block; height: 0.3rem; margin-top: 0.4rem; max-width: 14rem; border-radius: 1rem; background: var(--bs-secondary-bg); overflow: hidden; }
.barra-falta > span { display: block; height: 100%; background: var(--bs-success); }
.prazo {
  flex: none; padding: 0.25rem 0.6rem; border-radius: 999px; font-size: 0.75rem; font-weight: 600;
  background: var(--bs-tertiary-bg); color: var(--bs-secondary-color); border: 1px solid var(--bs-border-color);
}
.prazo.breve { background: #fff4dc; color: #8a5a00; border-color: #f6d48f; }
.prazo.urgente { background: var(--bs-danger-bg-subtle); color: var(--bs-danger-text-emphasis); border-color: var(--bs-danger-border-subtle); }
.tudo-lancado {
  display: flex; align-items: center; gap: 0.75rem; padding: 1rem; border-radius: 0.875rem;
  background: var(--bs-success-bg-subtle); color: var(--bs-success-text-emphasis); border: 1px solid var(--bs-success-border-subtle);
}
.tudo-icone {
  display: inline-flex; align-items: center; justify-content: center; width: 2rem; height: 2rem; border-radius: 50%;
  background: var(--bs-success); color: #fff; font-weight: 700; flex: none;
}
@media (max-width: 575.98px) {
  .item-falta { flex-wrap: wrap; }
  .prazo { margin-left: calc(2.75rem + 0.85rem); }
}
@media (prefers-reduced-motion: reduce) {
  .item-falta { transition: none; }
  .cartao-disciplina { transition: none; }
  .secao-disciplinas.destacar { animation: none; }
}
</style>
