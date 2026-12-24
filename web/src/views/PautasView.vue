<script setup>
import { computed, ref, watch } from 'vue';
import { pautas } from '@/api/recursos/notas.js';
import { usePedido, useAccao } from '@/composables/usePedido.js';
import { useAutenticacao } from '@/stores/autenticacao.js';
import { nota1, notaInteira, SITUACOES } from '@/util/formatar.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';
import CabecalhoOficial from '@/components/CabecalhoOficial.vue';
import AssinaturasPauta from '@/components/AssinaturasPauta.vue';

const props = defineProps({ id: { type: String, required: true } });
const auth = useAutenticacao();
const accao = useAccao();
const vista = ref('final'); // 1, 2, 3 ou 'final'

const pauta = usePedido(() => (vista.value === 'final'
  ? pautas.final(props.id)
  : pautas.trimestral(props.id, vista.value)));
watch(vista, () => pauta.executar());
const p = computed(() => pauta.dados.value);

const qualitativa = computed(() => p.value?.linhas[0] && 'descritiva' in p.value.linhas[0]);
// Pauta final da Iniciação: a avaliação em texto dos três trimestres e a situação, sem notas
const porTrimestre = computed(() => Boolean(p.value?.linhas[0]?.avaliacoes));
const colunas = computed(() => (p.value?.linhas[0]?.notas ? Object.keys(p.value.linhas[0].notas) : (p.value?.disciplinas ?? []).map((d) => d.sigla)));
const chaves = computed(() => new Set((p.value?.disciplinas ?? []).filter((d) => d.chave).map((d) => d.sigla)));
const minima = computed(() => p.value?.turma.notaMinimaAprovacao ?? 10);
const podePublicar = computed(() => vista.value !== 'final' && p.value && !p.value.publicada && (auth.pedagogica || auth.dirige(props.id)));
const podeExportar = computed(() => auth.pedagogica || auth.dirige(props.id));

const resumo = computed(() => {
  if (vista.value !== 'final' || !p.value) return null;
  const c = { transita: 0, nao_transita: 0, pendente: 0, concluido: 0 };
  for (const l of p.value.linhas) c[l.situacao] = (c[l.situacao] ?? 0) + 1;
  return c;
});

async function publicar() {
  if (!confirm(`Publicar as notas do ${vista.value}.º trimestre? Depois disso, os professores já não as podem alterar.`)) return;
  await accao.correr(() => pautas.publicarTrimestre(props.id, vista.value), 'Trimestre publicado.');
  pauta.executar();
}
async function pdf() {
  const nome = `pauta-${vista.value === 'final' ? 'final' : `${vista.value}-trimestre`}-${p.value.turma.designacao.replace(/\W+/g, '-')}.pdf`;
  await accao.correr(() => pautas.descarregar(props.id, vista.value, nome, 'pdf'));
}
async function exportar() {
  await accao.correr(() => pautas.descarregar(props.id, 'final', `pauta-final-${p.value.turma.designacao.replace(/\W+/g, '-')}.csv`, 'csv'));
}
const valor = (v) => (vista.value === 'final' ? notaInteira(v) : nota1(v));

// Sem onclick no HTML: a política de segurança (CSP) bloqueia os eventos escritos em linha
const imprimir = () => window.print();
</script>

<template>
  <RouterLink :to="{ name: 'turma', params: { id } }" class="small nao-imprimir">&larr; Turma</RouterLink>
  <CabecalhoOficial v-if="p" :titulo="vista === 'final' ? 'Pauta final' : `Pauta do ${vista}.º trimestre`"
                    :dados="[['Turma', p.turma.designacao], ['Data', new Date().toLocaleDateString('pt-AO')]]" />
  <div class="d-flex flex-wrap justify-content-between align-items-end gap-2 my-2 nao-imprimir">
    <h1 class="h4 mb-0">Pauta {{ vista === 'final' ? 'final' : `do ${vista}.º trimestre` }}<template v-if="p"> · {{ p.turma.designacao }}</template></h1>
    <div class="btn-group nao-imprimir" role="group" aria-label="Pauta">
      <template v-for="v in [1, 2, 3, 'final']" :key="v">
        <input :id="`pv-${v}`" v-model="vista" type="radio" class="btn-check" name="vista" :value="v" />
        <label class="btn btn-outline-primary" :for="`pv-${v}`">{{ v === 'final' ? 'Final' : `${v}.º T` }}</label>
      </template>
    </div>
  </div>
  <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />

  <EstadoPedido :carregando="pauta.carregando.value" :erro="pauta.erro.value" :vazio="p?.linhas.length === 0"
                texto-vazio="A turma não tem alunos." @repetir="pauta.executar()">
    <template v-if="p">
      <div class="d-flex flex-wrap gap-2 align-items-center mb-2 nao-imprimir">
        <span v-if="vista !== 'final'" class="badge" :class="p.publicada ? 'text-bg-success' : 'text-bg-secondary'">{{ p.publicada ? 'Publicada' : 'Por publicar' }}</span>
        <template v-if="resumo">
          <span class="badge text-bg-success">{{ resumo.transita + resumo.concluido }} transitam</span>
          <span v-if="!porTrimestre" class="badge text-bg-danger">{{ resumo.nao_transita }} não transitam</span>
          <span v-if="resumo.pendente" class="badge text-bg-secondary">{{ resumo.pendente }} pendentes</span>
        </template>
        <span class="flex-grow-1"></span>
        <button v-if="podePublicar" type="button" class="btn btn-sm btn-primary" :disabled="accao.ocupado.value" @click="publicar">Publicar trimestre</button>
        <button v-if="!qualitativa" type="button" class="btn btn-sm btn-primary" :disabled="accao.ocupado.value" @click="pdf">PDF</button>
        <button v-if="vista === 'final' && podeExportar" type="button" class="btn btn-sm btn-outline-primary" @click="exportar">Exportar CSV</button>
        <button type="button" class="btn btn-sm btn-outline-secondary" @click="imprimir">Imprimir</button>
      </div>

      <div v-if="qualitativa" class="list-group shadow-sm">
        <div v-for="l in p.linhas" :key="l.aluno.id" class="list-group-item">
          <strong>{{ l.aluno.nome }}</strong>
          <p class="mb-0 small" :class="{ 'text-body-secondary fst-italic': !l.descritiva }">{{ l.descritiva ?? 'Sem avaliação lançada.' }}</p>
        </div>
      </div>

      <template v-else-if="porTrimestre">
        <p class="visto d-none d-print-block">Visto: O(A) Director(a) da Escola<span></span></p>
        <div class="table-responsive card shadow-sm">
          <table class="table table-sm table-bordered table-hover mb-0 tabela-avaliacoes align-middle">
            <caption class="visually-hidden">Pauta final da Iniciação</caption>
            <thead>
              <tr>
                <th scope="col" class="text-center">N.º</th><th scope="col">Nome</th>
                <th v-for="t in [1, 2, 3]" :key="t" scope="col">{{ t }}.º trimestre</th>
                <th scope="col" class="text-center">Situação</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(l, i) in p.linhas" :key="l.aluno.id">
                <td class="text-center">{{ i + 1 }}</td>
                <td>{{ l.aluno.nome }}<br /><span class="small text-body-secondary">{{ l.aluno.numeroProcesso }}</span></td>
                <td v-for="t in [1, 2, 3]" :key="t" :class="{ 'text-body-secondary': !l.avaliacoes[t] }">{{ l.avaliacoes[t] ?? '—' }}</td>
                <td class="text-center" :title="l.motivos?.join(' ')">
                  <span class="badge" :class="SITUACOES[l.situacao]?.classe">{{ SITUACOES[l.situacao]?.texto }}</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>

      <div v-else class="table-responsive card shadow-sm">
        <table class="table table-sm table-bordered table-hover mb-0 tabela-pauta coluna-fixa-2 text-center align-middle">
          <caption class="visually-hidden">Pauta</caption>
          <thead>
            <tr>
              <th scope="col">N.º</th><th scope="col" class="text-start">Nome</th>
              <th v-for="c in colunas" :key="c" scope="col">{{ c }}<span v-if="chaves.has(c)" title="Disciplina-chave" aria-label="disciplina-chave">*</span></th>
              <th scope="col">Neg.</th><th v-if="vista === 'final'" scope="col">Situação</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(l, i) in p.linhas" :key="l.aluno.id">
              <td>{{ i + 1 }}</td>
              <td class="text-start">{{ l.aluno.nome }}<br /><span class="small text-body-secondary">{{ l.aluno.numeroProcesso }}</span></td>
              <td v-for="c in colunas" :key="c" :class="{ negativa: l.notas[c] !== null && l.notas[c] < minima }">{{ valor(l.notas[c]) }}<sup
                v-if="vista === 'final' && l.votos?.[c]" class="text-primary" :title="`${l.votos[c]} valor(es) votado(s) no conselho de notas`">+{{ l.votos[c] }}</sup></td>
              <td>{{ l.negativas }}</td>
              <td v-if="vista === 'final'" :title="l.motivos?.join(' ')">
                <span class="badge" :class="SITUACOES[l.situacao]?.classe">{{ SITUACOES[l.situacao]?.texto }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <!-- Só a legenda dos sinais da tabela; as fórmulas não aparecem na pauta -->
      <p v-if="chaves.size || (vista === 'final' && p.linhas.some((l) => Object.keys(l.votos ?? {}).length))" class="small text-body-secondary mt-2">
        <template v-if="chaves.size">* Disciplina-chave. </template>
        <template v-if="vista === 'final' && p.linhas.some((l) => Object.keys(l.votos ?? {}).length)"><sup class="text-primary">+n</sup> valores votados no conselho de notas.</template>
      </p>
      <AssinaturasPauta v-if="porTrimestre" :cargos="['O(A) Professor(a)']" />
      <AssinaturasPauta v-else-if="!qualitativa" />
    </template>
  </EstadoPedido>
</template>

<style scoped>
.tabela-avaliacoes { min-width: 44rem; }
.tabela-avaliacoes td { overflow-wrap: anywhere; }
/* Visto do director por cima da tabela, só na impressão */
.visto { width: 70mm; margin: 0 0 4mm; font-size: 10pt; text-align: center; color: #000; }
.visto span { display: block; height: 9mm; border-bottom: 1px solid #000; }
@media print { .tabela-avaliacoes { min-width: 0; } .tabela-avaliacoes tr { break-inside: avoid; } }
</style>
