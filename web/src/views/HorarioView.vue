<script setup>
import { computed, ref, watch } from 'vue';
import { onBeforeRouteLeave } from 'vue-router';
import { anosLectivos } from '@/api/recursos/estrutura.js';
import { horario as recursoHorario } from '@/api/recursos/academico.js';
import { turmas as recursoTurmas } from '@/api/recursos/turmas.js';
import { useAutenticacao } from '@/stores/autenticacao.js';
import { useAccao, usePedido } from '@/composables/usePedido.js';
import { useHorario } from '@/composables/useHorario.js';
import { DIAS, NOMES_TURNOS, TURNOS } from '@/dominio/horario/problema.js';
import { horasDoDia, horasDoTurno } from '@/dominio/horario/horas.js';
import { dataHora } from '@/util/formatar.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';
import IconeMenu from '@/components/IconeMenu.vue';
import GrelhaHorario from '@/components/GrelhaHorario.vue';
import HorasTempos from '@/components/HorasTempos.vue';
import SalasHorario from '@/components/SalasHorario.vue';
import SubstituicoesHorario from '@/components/SubstituicoesHorario.vue';

// Horário automático (RF119): o director ou um subdirector abre a página e o horário aparece feito, a partir da
// distribuição dos professores e da carga horária. Pode comparar propostas, mudar aulas de lugar (RF124), fixá-las e dizer
// em que dias um professor não pode; o resto refaz-se sozinho. Só fica na base de dados com «Gravar horário».
const auth = useAutenticacao();
const h = useHorario();
const anos = usePedido(() => anosLectivos.listar(), { inicial: [] });
const anoId = ref('');
watch(() => anos.dados.value, (lista) => { if (!anoId.value) anoId.value = lista.find((a) => a.activo)?.id ?? lista[0]?.id ?? ''; });

const vista = ref('');
const pedido = usePedido(async () => {
  if (!anoId.value) return null;
  // Com alterações por gravar, uma actualização automática (a rede voltou) não as apaga
  if (h.dados.value?.anoLectivo?.id === anoId.value && h.porGravar.value) return h.dados.value;
  const r = await recursoHorario.obter({ anoLectivo: anoId.value });
  h.carregar(r);
  if (!vistaValida()) vista.value = h.problema.value.turmas.length ? 't0' : '';
  return r;
}, { imediato: false });
watch(anoId, () => { vista.value = ''; pedido.executar(); });

const vistaValida = () => (vista.value[0] === 't' ? indice.value < h.problema.value.turmas.length : vista.value[0] === 'p');
const indice = computed(() => Number(vista.value.slice(1)));
const ehProfessor = computed(() => vista.value[0] === 'p');
const professor = computed(() => (ehProfessor.value ? h.problema.value.professores[indice.value] : null));
const comAulas = computed(() => {
  const usados = new Set(h.problema.value.turmas.flatMap((t) => t.disciplinas.map((d) => d.professor)));
  return h.problema.value.professores.map((p, i) => ({ ...p, i })).filter((p) => usados.has(p.i));
});
const desactualizado = computed(() => !h.porGravar.value && h.avaliacao.value && !h.avaliacao.value.valido);
const podeDistribuir = computed(() => auth.podeVer('distribuicao'));
const decimal = (n) => n.toFixed(1).replace('.', ',');
const furos = (n) => `${n} ${n === 1 ? 'furo' : 'furos'}`;
const vazios = (n) => `${n} ${n === 1 ? 'dia vazio' : 'dias vazios'} pelo meio`;
const resumo = computed(() => {
  const a = h.avaliacao.value;
  return [
    [a.isolados, a.isolados === 1 ? 'tempo sozinho que podia estar junto a outro da mesma disciplina' : 'tempos sozinhos que podiam estar juntos a outros da mesma disciplina'],
    [decimal(a.comAulas ? a.dias / a.comAulas : 0), 'dias de escola por professor, em média'],
    [a.diasVazios, `${a.diasVazios === 1 ? 'dia' : 'dias'} sem aulas pelo meio da semana, somando todos os professores`],
    [a.furos, `${a.furos === 1 ? 'tempo' : 'tempos'} de espera entre aulas, somando todos os professores`],
    [a.evitarNoFim, a.evitarNoFim === 1 ? 'dia de uma turma acaba em Física ou Química' : 'dias de turmas acabam em Física ou Química'],
  ];
});

const accao = useAccao();
async function gravar() {
  const r = await accao.correr(() => recursoHorario.gravar(h.corpo(), undefined, { fila: false }), 'Horário gravado.');
  if (r) h.gravado();
}
// Publicar é um passo à parte: o que está gravado é o rascunho da direcção
async function publicar() {
  // As horas vão com o horário: quem publica confirma-as, mesmo que ainda sejam as sugeridas
  const usados = new Set(h.problema.value.turmas.map((t) => t.turno));
  const horas = TURNOS.filter((_, i) => usados.has(i)).map((t) => `${NOMES_TURNOS[t]}: ${horasDoDia(h.dados.value.horas[t])}`).join('\n');
  if (!window.confirm(`Publicar o horário? Os professores, os alunos e os encarregados passam a vê-lo, com estas horas:\n${horas}`)) return;
  const r = await accao.correr(() => recursoHorario.publicar({ anoLectivo: anoId.value }, { fila: false }), 'Horário publicado.');
  if (r) h.publicado.value = r;
}
async function gravarHoras(horas) {
  const r = await accao.correr(() => recursoHorario.gravarHoras(horas, undefined, { fila: false }), 'Horas gravadas.');
  if (r) h.mudarHoras(r);
}
async function mudarSala({ turma, sala }) {
  const r = await accao.correr(() => recursoTurmas.actualizar(turma, { sala }), 'Sala mudada.');
  if (r) h.mudarSala(turma, sala);
}
const horasPorTurno = computed(() => TURNOS.map((t) => horasDoTurno(h.dados.value.horas[t])));
async function retirar() {
  if (!window.confirm('Retirar o horário? Os professores, os alunos e os encarregados deixam de o ver. O que está gravado não se perde.')) return;
  await accao.correr(async () => { await recursoHorario.retirar(anoId.value); h.publicado.value = null; }, 'Horário retirado.');
}
// O PDF sai do horário gravado: com alterações por gravar, primeiro grava-se
const nomeFicheiro = (s) => s.replace(/[ªº]/g, '').normalize('NFKD').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
const pdf = (so) => {
  const actual = ehProfessor.value ? professor.value : h.problema.value.turmas[indice.value];
  const plural = ehProfessor.value ? 'professores' : 'turmas';
  return accao.correr(() => recursoHorario.pdf(`horario-${so ? nomeFicheiro(actual.nome ?? actual.designacao) : plural}.pdf`,
    { anoLectivo: anoId.value, vista: plural, ...(so ? { id: actual.id } : {}) }));
};
// Só pergunta a quem mexeu: abrir a página, ver o horário que ela fez e sair não perde nada
onBeforeRouteLeave(() => !h.mexido.value || !h.avaliacao.value?.valido || window.confirm('O horário ainda não foi gravado. Sair sem gravar?'));
</script>

<template>
  <div class="d-flex flex-wrap justify-content-between align-items-end gap-2 mb-3">
    <div>
      <h1 class="h4 mb-0">Horário</h1>
      <span class="text-body-secondary small">Feito a partir da distribuição dos professores e da carga horária.</span>
    </div>
    <div class="d-flex flex-wrap gap-2 align-items-center">
      <label for="h-ano" class="small">Ano lectivo</label>
      <select id="h-ano" v-model="anoId" class="form-select form-select-sm w-auto" :disabled="h.aGerar.value">
        <option v-for="a in anos.dados.value" :key="a.id" :value="a.id">{{ a.designacao }}{{ a.activo ? ' (activo)' : '' }}</option>
      </select>
    </div>
  </div>
  <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />

  <EstadoPedido :carregando="pedido.carregando.value || anos.carregando.value" :erro="pedido.erro.value ?? anos.erro.value"
                :vazio="!h.problema.value?.turmas.length" @repetir="anoId ? pedido.executar() : anos.executar()">
    <template #vazio>
      Ainda não há disciplinas com professor e carga horária neste ano lectivo.
      <RouterLink v-if="podeDistribuir" :to="{ name: 'distribuicao' }">Distribuir os professores</RouterLink>
    </template>

    <div class="d-flex flex-wrap gap-2 align-items-center mb-3">
      <button type="button" class="btn btn-warning fw-semibold" :disabled="h.aGerar.value || accao.ocupado.value" data-gerar @click="h.gerarDeNovo()">
        <span v-if="h.aGerar.value" class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>
        {{ h.aGerar.value ? 'A gerar…' : h.grelha.value ? 'Gerar de novo' : 'Gerar horário' }}</button>
      <button type="button" class="btn btn-primary" :disabled="!h.porGravar.value || !h.avaliacao.value?.valido || h.aGerar.value || accao.ocupado.value" data-gravar @click="gravar">
        {{ accao.ocupado.value ? 'A gravar…' : 'Gravar horário' }}</button>
      <span v-if="h.porGravar.value && h.avaliacao.value?.valido && !h.aGerar.value" class="badge text-bg-warning">por gravar</span>
      <div class="form-check mb-0 ms-md-auto">
        <input id="h-sabado" class="form-check-input" type="checkbox" :checked="h.aulasAoSabado.value" :disabled="h.aGerar.value" @change="h.mudarSabado($event.target.checked)" />
        <label class="form-check-label small" for="h-sabado">As turmas de dia também têm aulas ao sábado de manhã</label>
      </div>
    </div>

    <div v-if="h.grelha.value" class="d-flex flex-wrap gap-2 align-items-center mb-3 small" data-publicacao>
      <span v-if="!h.publicado.value"><strong>Rascunho.</strong> Só a direcção vê este horário.</span>
      <span v-else-if="h.publicado.value.actual && !h.porGravar.value"><strong>Publicado</strong> em {{ dataHora(h.publicado.value.em) }}. Os professores, os alunos e os encarregados vêem este horário.</span>
      <span v-else><strong>Há mudanças por publicar.</strong> Os professores, os alunos e os encarregados ainda vêem o horário de {{ dataHora(h.publicado.value.em) }}.</span>
      <button v-if="!h.publicado.value?.actual || h.porGravar.value" type="button" class="btn btn-sm btn-success" data-publicar
              :disabled="h.porGravar.value || !h.avaliacao.value?.valido || h.aGerar.value || accao.ocupado.value" @click="publicar">
        {{ h.porGravar.value ? 'Grave para publicar' : 'Publicar' }}</button>
      <button v-if="h.publicado.value" type="button" class="btn btn-sm btn-outline-secondary" data-retirar :disabled="h.aGerar.value || accao.ocupado.value" @click="retirar">Retirar</button>
    </div>
    <HorasTempos :horas="h.dados.value.horas" :sugeridas="h.dados.value.horasSugeridas" :ocupado="accao.ocupado.value" @gravar="gravarHoras" />
    <SubstituicoesHorario v-if="h.grelha.value && !h.porGravar.value" :problema="h.problema.value" :grelha="h.grelha.value" :horas="horasPorTurno" />
    <SalasHorario v-if="h.grelha.value" :problema="h.problema.value" :grelha="h.grelha.value" :ocupado="accao.ocupado.value || h.aGerar.value" @mudar="mudarSala" />
    <p class="small mb-2" role="status" aria-live="polite" data-aviso>{{ h.mudancas.value.length ? '' : h.aviso.value }}</p>
    <div v-if="h.causas.value.length" class="alert alert-danger py-2" role="alert" data-causas>
      <strong>Não foi possível fazer o horário com estas condições.</strong>
      <ul class="mb-0"><li v-for="c in h.causas.value" :key="c">{{ c }}</li></ul>
    </div>
    <div v-else-if="desactualizado" class="alert alert-warning py-2" role="alert" data-desactualizado>
      A distribuição, a carga horária ou as turmas mudaram depois de gravar este horário. Carregue em «Gerar de novo».
    </div>
    <details v-if="h.problema.value.deFora.length" class="alert alert-warning py-2">
      <summary>{{ h.problema.value.deFora.length }} {{ h.problema.value.deFora.length === 1 ? 'disciplina ficou' : 'disciplinas ficaram' }} fora do horário</summary>
      <ul class="mb-1 small"><li v-for="d in h.problema.value.deFora" :key="d.turma + d.disciplina">{{ d.turma }}: {{ d.disciplina }} ({{ d.motivo }})</li></ul>
      <RouterLink v-if="podeDistribuir" class="small" :to="{ name: 'distribuicao', query: { sem: '1' } }">Abrir a Distribuição</RouterLink>
    </details>

    <template v-if="h.grelha.value">
      <div v-if="h.propostas.value.length > 1" class="row g-2 mb-3" role="group" aria-label="Propostas de horário">
        <div v-for="(p, i) in h.propostas.value" :key="p.nome" class="col-md-4">
          <button type="button" class="btn w-100 h-100 text-start" :class="i === h.escolhida.value ? 'btn-primary' : 'btn-outline-primary'"
                  :aria-pressed="i === h.escolhida.value" :disabled="h.aGerar.value" data-proposta @click="h.escolher(i)">
            <strong class="d-block">{{ p.nome }}</strong>
            <span class="d-block small">{{ p.texto }}</span>
            <span class="d-block small">{{ decimal(p.avaliacao.dias / p.avaliacao.comAulas) }} dias por professor, {{ vazios(p.avaliacao.diasVazios) }}, {{ furos(p.avaliacao.furos) }}</span>
          </button>
        </div>
      </div>

      <div class="d-flex flex-wrap gap-3 align-items-center mb-2">
        <label for="h-vista" class="small">Ver</label>
        <select id="h-vista" v-model="vista" class="form-select form-select-sm w-auto mw-100">
          <optgroup label="Turmas"><option v-for="(t, i) in h.problema.value.turmas" :key="t.id" :value="`t${i}`">{{ t.designacao }}</option></optgroup>
          <optgroup label="Professores"><option v-for="p in comAulas" :key="p.id" :value="`p${p.i}`">{{ p.nome }}</option></optgroup>
        </select>
        <button v-if="h.nFixas.value" type="button" class="btn btn-sm btn-outline-secondary" :disabled="h.aGerar.value" @click="h.soltar()">
          Soltar {{ h.nFixas.value === 1 ? 'a aula fixa' : `as ${h.nFixas.value} aulas fixas` }}</button>
        <div class="d-flex flex-wrap gap-2 align-items-center ms-md-auto" data-pdf>
          <span v-if="h.porGravar.value" class="small text-body-secondary">Grave o horário para o imprimir.</span>
          <template v-else>
            <button type="button" class="btn btn-sm btn-outline-primary d-inline-flex align-items-center gap-2" :disabled="h.aGerar.value || accao.ocupado.value" @click="pdf(true)">
              <IconeMenu nome="imprimir" :tamanho="16" />{{ ehProfessor ? 'PDF deste professor' : 'PDF desta turma' }}</button>
            <button type="button" class="btn btn-sm btn-outline-primary d-inline-flex align-items-center gap-2" :disabled="h.aGerar.value || accao.ocupado.value" @click="pdf(false)">
              <IconeMenu nome="imprimir" :tamanho="16" />{{ ehProfessor ? 'PDF de todos os professores' : 'PDF de todas as turmas' }}</button>
          </template>
        </div>
      </div>
      <fieldset v-if="professor" class="d-flex flex-wrap gap-3 mb-2" :disabled="h.aGerar.value" data-dias>
        <legend class="small float-none w-auto mb-0 fs-6">Pode vir à escola</legend>
        <div v-for="(dia, d) in DIAS" :key="dia" class="form-check mb-0">
          <input :id="`h-dia-${d}`" class="form-check-input" type="checkbox" :checked="!h.indisponivel.value[professor.id]?.includes(d + 1)"
                 @change="h.mudarDia(professor.id, d + 1, $event.target.checked)" />
          <label class="form-check-label small" :for="`h-dia-${d}`">{{ dia }}</label>
        </div>
      </fieldset>

      <GrelhaHorario v-if="vista" :problema="h.problema.value" :grelha="h.grelha.value" :fixas="h.fixas.value" :horas="horasPorTurno" :bloqueada="h.aGerar.value"
                     :turma="ehProfessor ? -1 : indice" :professor="ehProfessor ? indice : -1" @fixar="h.fixar" @mover="h.mover">
        <template v-if="h.mudancas.value.length" #parado>
          <span data-mudanca>{{ h.aviso.value }}</span>
          <button type="button" class="btn btn-sm btn-outline-secondary" data-anular @click="h.anular()">Anular</button>
        </template>
      </GrelhaHorario>
      <div v-if="h.acertar.value.length" class="alert alert-warning py-2 mt-2" role="alert" data-acertar>
        <strong>Antes de gravar, falta acertar:</strong>
        <ul class="mb-0"><li v-for="c in h.acertar.value.slice(0, 6)" :key="c">{{ c }}</li></ul>
        <span v-if="h.acertar.value.length > 6">E mais {{ h.acertar.value.length - 6 }}.</span>
      </div>
      <p class="small text-body-secondary mt-1">{{ ehProfessor
        ? 'Desmarque um dia e o horário refaz-se sozinho, a mexer em poucas aulas.'
        : 'Uma aula fixa não sai do lugar ao gerar de novo. As aulas que mudar à mão ficam fixas.' }}</p>

      <dl class="row g-2 mt-2" aria-label="Resumo do horário">
        <div v-for="[n, texto] in resumo" :key="texto" class="col-md-4"><dt class="h4 mb-0">{{ n }}</dt><dd class="small text-body-secondary mb-0">{{ texto }}</dd></div>
      </dl>
    </template>
  </EstadoPedido>
</template>
