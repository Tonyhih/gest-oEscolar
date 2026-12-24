<script setup>
import { computed } from 'vue';
import { useDadosPortal } from '@/composables/useDadosPortal.js';
import { data as fData, kz, nota1 } from '@/util/formatar.js';
import { dividirPropinas, resumoTrimestres } from '@/util/portal.js';
import CartaoGrafico from '@/components/portal/CartaoGrafico.vue';
import GraficoMediaTrimestres from '@/components/portal/GraficoMediaTrimestres.vue';
import GraficoNotasDisciplinas from '@/components/portal/GraficoNotasDisciplinas.vue';
import GraficoFaltasMes from '@/components/portal/GraficoFaltasMes.vue';
import GraficoPropinas from '@/components/portal/GraficoPropinas.vue';
import QuadroHonra from '@/components/QuadroHonra.vue';
import SituacaoAluno from '@/components/portal/SituacaoAluno.vue';

// Início do portal: só um dashboard. Quatro números (cada um abre a sua página), os gráficos
// (média por trimestre, notas por disciplina, faltas por mês, propinas) e o ranking da turma:
// a posição do próprio aluno, sem os colegas, e o quadro de honra já publicado. No fim do ano, com o 3.º trimestre
// publicado, a situação do aluno (transitou ou não) vem em destaque antes de tudo.
const { r, ehAluno, leitor, negativa } = useDadosPortal();

const trimestres = computed(() => (r.value?.tipo === 'notas'
  ? resumoTrimestres(r.value.disciplinas, r.value.trimestresPublicados, r.value.matricula.notaMinimaAprovacao) : []));
const ultimo = computed(() => trimestres.value.at(-1) ?? null);
const totalFaltas = computed(() => (r.value?.faltas ?? []).reduce((t, f) => ({
  injustificadas: t.injustificadas + f.injustificadas, justificadas: t.justificadas + f.justificadas,
  disciplinares: t.disciplinares + (f.disciplinares ?? 0),
}), { injustificadas: 0, justificadas: 0, disciplinares: 0 }));
const propinas = computed(() => dividirPropinas(r.value?.financas?.pendentes ?? []));
const alertaFaltas = computed(() => (r.value?.alertasFaltas ?? []).length > 0);
</script>

<template>
  <SituacaoAluno v-if="r.situacao" :situacao="r.situacao" :eh-aluno="ehAluno" :nome="leitor.nome" :ano-lectivo="r.matricula.anoLectivo" />
  <div class="row g-2 g-md-3 mb-3 indicadores">
    <div v-if="r.tipo === 'notas'" class="col-6 col-lg-3">
      <RouterLink :to="{ name: 'portal-notas' }" class="indicador" data-indicador="notas">
        <span class="rotulo">{{ ultimo ? `${ehAluno ? 'A minha média' : 'Média'} do ${ultimo.trimestre}.º trimestre` : ehAluno ? 'As minhas notas' : 'Notas' }}</span>
        <span class="valor" :class="{ 'text-danger': ultimo && negativa(ultimo.media) }">{{ ultimo ? nota1(ultimo.media) : '—' }}</span>
        <span class="detalhe" :class="{ 'text-danger': ultimo?.negativas }">
          {{ !ultimo ? 'Ainda sem notas publicadas' : ultimo.negativas ? `${ultimo.negativas} ${ultimo.negativas === 1 ? 'negativa' : 'negativas'}` : 'Sem negativas' }}</span>
      </RouterLink>
    </div>
    <div class="col-6 col-lg-3">
      <RouterLink :to="{ name: 'portal-faltas' }" class="indicador" :class="{ alerta: alertaFaltas }" data-indicador="faltas">
        <span class="rotulo">Faltas injustificadas</span>
        <span class="valor" :class="{ 'text-danger': totalFaltas.injustificadas }">{{ totalFaltas.injustificadas }}</span>
        <span class="detalhe" :class="{ 'text-danger': totalFaltas.disciplinares || alertaFaltas }">
          {{ alertaFaltas ? 'Perto do limite · ' : '' }}{{ totalFaltas.disciplinares ? `${totalFaltas.disciplinares} vermelha(s) · ` : '' }}{{ totalFaltas.justificadas }} justificada(s)</span>
      </RouterLink>
    </div>
    <div v-if="r.financas" class="col-6 col-lg-3">
      <RouterLink :to="{ name: 'portal-propinas' }" class="indicador" data-indicador="propinas">
        <span class="rotulo">Propinas em atraso</span>
        <span class="valor" :class="{ 'text-danger': r.financas.totais.emAtraso > 0 }">{{ kz(r.financas.totais.emAtraso) }}</span>
        <span class="detalhe">{{ propinas.proxima ? `Próxima: ${fData(propinas.proxima.vencimento)}` : propinas.atraso.length ? `${propinas.atraso.length} por pagar` : 'Tudo pago' }}</span>
      </RouterLink>
    </div>
    <div class="col-6 col-lg-3">
      <RouterLink :to="{ name: 'portal-provas' }" class="indicador" data-indicador="prova">
        <span class="rotulo">Próxima prova</span>
        <span class="valor">{{ r.proximasProvas?.length ? fData(r.proximasProvas[0].data).slice(0, 5) : '—' }}</span>
        <span class="detalhe">{{ r.proximasProvas?.length ? r.proximasProvas[0].disciplina : 'Sem provas marcadas' }}</span>
      </RouterLink>
    </div>
  </div>

  <div class="row g-3">
    <template v-if="r.tipo === 'notas'">
      <div class="col-lg-6">
        <CartaoGrafico :titulo="ehAluno ? 'A minha média por trimestre' : 'Média por trimestre'" :para="{ name: 'portal-notas' }" texto-para="Ver as notas">
          <GraficoMediaTrimestres v-if="trimestres.length" :trimestres="trimestres" :escala-maxima="r.matricula.escalaMaxima"
                                  :nota-minima="r.matricula.notaMinimaAprovacao" />
          <p v-else class="small text-body-secondary mb-0">A média aparece aqui quando a escola publicar o 1.º trimestre.</p>
        </CartaoGrafico>
      </div>
      <div class="col-lg-6">
        <!-- Ranking: o lugar do próprio na turma (sem os colegas) e o quadro de honra publicado -->
        <QuadroHonra :url="`/portal/alunos/${r.aluno.id}/quadro-honra`" :destacar="r.aluno.id" :rotulo-destaque="ehAluno ? 'Eu' : 'Educando'"
                     :limite="5" portal posicao :rotulo-posicao="ehAluno ? 'A minha posição na turma' : `Posição de ${leitor.nome} na turma`"
                     titulo="Ranking da turma" />
      </div>
      <div class="col-lg-6">
        <CartaoGrafico titulo="Notas por disciplina" :subtitulo="ultimo ? `${ultimo.trimestre}.º trimestre` : ''" :para="{ name: 'portal-notas' }" texto-para="Ver a pauta">
          <GraficoNotasDisciplinas :disciplinas="r.disciplinas" :publicados="r.trimestresPublicados" :escala-maxima="r.matricula.escalaMaxima"
                                   :nota-minima="r.matricula.notaMinimaAprovacao" />
        </CartaoGrafico>
      </div>
    </template>
    <div class="col-lg-6">
      <CartaoGrafico titulo="Faltas por mês" :para="{ name: 'portal-faltas' }" texto-para="Ver as faltas">
        <GraficoFaltasMes :faltas="r.faltasLista ?? []" />
      </CartaoGrafico>
    </div>
    <div v-if="r.financas" class="col-lg-6">
      <CartaoGrafico titulo="Propinas do ano" :para="{ name: 'portal-propinas' }" texto-para="Ver as propinas">
        <GraficoPropinas :totais="r.financas.totais" />
      </CartaoGrafico>
    </div>
  </div>
</template>

<style scoped>
.indicador {
  display: flex; flex-direction: column; align-items: flex-start; width: 100%; height: 100%; padding: 0.85rem 1rem; text-align: left;
  border: 1px solid var(--ge-borda); border-radius: 0.9rem; background: var(--bs-body-bg); color: inherit; text-decoration: none;
  transition: border-color 0.15s, transform 0.12s;
}
.indicador:hover, .indicador:focus-visible { border-color: var(--ge-azul); transform: translateY(-1px); }
.indicador.alerta { border-color: var(--bs-warning); background: #fffaf0; }
.indicador .rotulo { font-size: 0.8rem; color: var(--bs-secondary-color); }
.indicador .valor { font-family: var(--bs-body-font-family); font-size: 1.5rem; font-weight: 800; color: var(--bs-primary); line-height: 1.3; }
.indicador .detalhe { font-size: 0.78rem; color: var(--bs-secondary-color); }
@media (max-width: 575.98px) {
  .indicador { padding: 0.7rem 0.8rem; }
  .indicador .valor { font-size: 1.25rem; }
}
</style>
