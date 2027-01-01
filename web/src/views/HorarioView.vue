<script setup>
import { computed, ref, watch } from 'vue';
import { onBeforeRouteLeave } from 'vue-router';
import { anosLectivos } from '@/api/recursos/estrutura.js';
import { horario as recursoHorario } from '@/api/recursos/academico.js';
import { turmas as recursoTurmas } from '@/api/recursos/turmas.js';
import { useAutenticacao } from '@/stores/autenticacao.js';
import { useAccao, usePedido } from '@/composables/usePedido.js';
import { useHorario } from '@/composables/useHorario.js';
import { DIAS, NOMES_TURNOS, TURNOS, comCargaImpar, emLista, noOposto, turnoOposto } from '@/dominio/horario/problema.js';
import { horasDoDia, horasDoTurno } from '@/dominio/horario/horas.js';
import { dataHora } from '@/util/formatar.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';
import IconeMenu from '@/components/IconeMenu.vue';
import GrelhaHorario from '@/components/GrelhaHorario.vue';
import HorasTempos from '@/components/HorasTempos.vue';
import EspacosEscola from '@/components/EspacosEscola.vue';
import RegrasDisciplinas from '@/components/RegrasDisciplinas.vue';
import SalasHorario from '@/components/SalasHorario.vue';
import SubstituicoesHorario from '@/components/SubstituicoesHorario.vue';

// Horário automático (RF119): o director ou um subdirector abre a página e o horário aparece feito, a partir da
// distribuição dos professores e da carga horária. Pode comparar propostas, mudar aulas de lugar (RF124), fixá-las, pôr
// aulas no período oposto (RF127) e dizer em que dias um professor não pode; o resto refaz-se sozinho. Só fica na base de
// dados com «Gravar horário». Uma turma que esteja boa tranca-se, e gerar de novo só mexe nas outras (RF130). A tabela é o
// centro da página (RF128): o que se usa de vez em quando está em baixo, como as regras das disciplinas (RF131)
// e os espaços da escola (RF132).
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
/** Em que ponto está o horário, numa palavra; a frase inteira fica na dica. */
const estado = computed(() => {
  if (h.porGravar.value) return { texto: 'Por gravar', classe: 'text-bg-warning', dica: 'Há mudanças que ainda não foram gravadas.' };
  if (!h.publicado.value) return { texto: 'Rascunho', classe: 'text-bg-secondary', dica: 'Só a direcção vê este horário.' };
  const em = dataHora(h.publicado.value.em);
  return h.publicado.value.actual ? { texto: 'Publicado', classe: 'text-bg-success', dica: `Publicado em ${em}. Os professores, os alunos e os encarregados vêem este horário.` }
    : { texto: 'Por publicar', classe: 'text-bg-warning', dica: `Os professores, os alunos e os encarregados ainda vêem o horário de ${em}.` };
});
/** «Física, História e Inglês»: porque é que esta turma tem tempos sozinhos, mesmo num horário bem feito. */
const impares = computed(() => {
  const nomes = ehProfessor.value ? [] : comCargaImpar(h.problema.value.turmas[indice.value] ?? { disciplinas: [] }).map((d) => d.nome);
  return emLista(nomes);
});
const podeDistribuir = computed(() => auth.podeVer('distribuicao'));
const accao = useAccao();
async function gravar() {
  const r = await accao.correr(() => recursoHorario.gravar(h.corpo(), undefined, { fila: false }), 'Horário gravado.');
  if (r) h.gravado(r.publicado);
}
// Publicar é um passo à parte: o que está gravado é o rascunho da direcção
async function publicar() {
  // As horas vão com o horário: quem publica confirma-as, mesmo que ainda sejam as sugeridas
  const usados = new Set(h.problema.value.turmas.flatMap((t, i) => [t.turno, ...(h.grelha.value[i].some((k, l) => k >= 0 && noOposto(l)) ? [turnoOposto(t.turno)] : [])]));
  const horas = TURNOS.filter((_, i) => usados.has(i)).map((t) => `${NOMES_TURNOS[t]}: ${horasDoDia(h.dados.value.horas[t])}`).join('\n');
  if (!window.confirm(`Publicar o horário? Os professores, os alunos e os encarregados passam a vê-lo, com estas horas:\n${horas}`)) return;
  const r = await accao.correr(() => recursoHorario.publicar({ anoLectivo: anoId.value }, { fila: false }), 'Horário publicado.');
  if (r) h.publicado.value = r;
}
async function gravarHoras(horas) {
  const r = await accao.correr(() => recursoHorario.gravarHoras(horas, undefined, { fila: false }), 'Horas gravadas.');
  if (r) h.mudarHoras(r);
}
async function gravarRegras(disciplinas) {
  const r = await accao.correr(() => recursoHorario.gravarRegras({ disciplinas }, undefined, { fila: false }), 'Regras gravadas.');
  if (r) h.mudarRegras(r.disciplinas);
}
async function gravarEspacos(corpo) {
  const r = await accao.correr(() => recursoHorario.gravarEspacos(corpo, undefined, { fila: false }), 'Espaços gravados.');
  if (r) h.mudarEspacos(r.espacos);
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
/** «cerca de 2 minutos»: por alto, porque depende do computador. */
const faltam = computed(() => {
  const s = h.avanco.value?.faltam;
  if (s == null) return 'Pode levar alguns minutos.';
  return s < 50 ? 'Falta menos de um minuto.' : s < 90 ? 'Falta cerca de um minuto.' : `Faltam cerca de ${Math.round(s / 60)} minutos.`;
});
const nPorFazer = computed(() => h.problema.value.turmas.length - h.nTrancadas.value);
// Só pergunta a quem mexeu, ou com um cálculo de minutos a meio: abrir a página, ver o horário que ela fez e sair não perde nada
onBeforeRouteLeave(() => {
  if (h.avanco.value) return window.confirm('O horário ainda está a ser feito. Sair e perder o cálculo?');
  return !h.mexido.value || !h.avaliacao.value?.valido || window.confirm('O horário ainda não foi gravado. Sair sem gravar?');
});
</script>

<template>
  <div class="d-flex flex-wrap align-items-center gap-2 mb-3">
    <h1 class="h4 mb-0 me-auto">Horário</h1>
    <label for="h-ano" class="visually-hidden">Ano lectivo</label>
    <select id="h-ano" v-model="anoId" class="form-select form-select-sm w-auto" :disabled="h.aGerar.value">
      <option v-for="a in anos.dados.value" :key="a.id" :value="a.id">{{ a.designacao }}{{ a.activo ? ' (activo)' : '' }}</option>
    </select>
  </div>
  <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />

  <EstadoPedido :carregando="pedido.carregando.value || anos.carregando.value" :erro="pedido.erro.value ?? anos.erro.value"
                :vazio="!h.problema.value?.turmas.length" @repetir="anoId ? pedido.executar() : anos.executar()">
    <template #vazio>
      Ainda não há disciplinas com professor e carga horária neste ano lectivo.
      <RouterLink v-if="podeDistribuir" :to="{ name: 'distribuicao' }">Distribuir os professores</RouterLink>
    </template>

    <div class="d-flex flex-wrap gap-2 align-items-center mb-3">
      <template v-if="h.grelha.value">
        <label for="h-vista" class="visually-hidden">Ver</label>
        <select id="h-vista" v-model="vista" class="form-select w-auto mw-100" :class="{ 'me-md-auto': ehProfessor }">
          <optgroup label="Turmas"><option v-for="(t, i) in h.problema.value.turmas" :key="t.id" :value="`t${i}`">{{ t.designacao }}{{ h.problema.value.trancadas[i] ? ' (trancada)' : '' }}</option></optgroup>
          <optgroup label="Professores"><option v-for="p in comAulas" :key="p.id" :value="`p${p.i}`">{{ p.nome }}</option></optgroup>
        </select>
        <button v-if="!ehProfessor && vista" type="button" class="btn d-inline-flex align-items-center gap-2 me-md-auto" :class="h.problema.value.trancadas[indice] ? 'btn-secondary' : 'btn-outline-secondary'"
                :aria-pressed="h.problema.value.trancadas[indice]" :disabled="h.aGerar.value || accao.ocupado.value" data-trancar title="Numa turma trancada, «Gerar de novo» não muda nada." @click="h.trancar(indice)">
          <IconeMenu nome="cadeado" :tamanho="16" />{{ h.problema.value.trancadas[indice] ? 'Destrancar' : 'Trancar turma' }}</button>
      </template>
      <button type="button" class="btn btn-warning fw-semibold" :disabled="h.aGerar.value || accao.ocupado.value" data-gerar @click="h.gerarDeNovo()">
        <span v-if="h.aGerar.value" class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>
        {{ h.aGerar.value ? 'A gerar…' : h.grelha.value ? 'Gerar de novo' : 'Gerar horário' }}</button>
      <button type="button" class="btn btn-primary" :disabled="!h.porGravar.value || !h.avaliacao.value?.valido || h.aGerar.value || accao.ocupado.value" data-gravar @click="gravar">
        {{ accao.ocupado.value ? 'A gravar…' : 'Gravar horário' }}</button>
      <span v-if="h.grelha.value" class="d-inline-flex flex-wrap gap-2 align-items-center" data-publicacao>
        <button v-if="!h.publicado.value?.actual || h.porGravar.value" type="button" class="btn btn-success" data-publicar
                :disabled="h.porGravar.value || !h.avaliacao.value?.valido || h.aGerar.value || accao.ocupado.value" @click="publicar">Publicar</button>
        <span class="badge" :class="estado.classe" :title="estado.dica" data-estado>{{ estado.texto }}</span>
      </span>
    </div>

    <div v-if="h.avanco.value" class="card mb-3" data-avanco>
      <div class="card-body py-3 d-flex flex-wrap gap-2 align-items-center">
        <div class="me-auto">
          <strong>A fazer o horário de {{ nPorFazer }} turmas.</strong>
          <span class="small d-block" role="status">{{ h.aAcabar.value ? 'A arrumar o que já está feito: são só uns segundos.'
            : `${h.avanco.value.tentativa > 1 ? 'Ainda não cabia tudo: a tentar outra vez. ' : ''}Deixe esta página aberta. ${faltam}` }}</span>
        </div>
        <button type="button" class="btn btn-sm btn-outline-primary" :disabled="h.aAcabar.value" data-acabar @click="h.acabar()">Parar e ficar com o melhor até agora</button>
        <div class="progress w-100" role="progressbar" aria-label="Avanço do horário" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="Math.round(h.avanco.value.feito * 100)">
          <div class="progress-bar" :class="{ 'progress-bar-striped progress-bar-animated': h.aAcabar.value }" :style="{ width: `${Math.round(h.avanco.value.feito * 100)}%` }"></div>
        </div>
      </div>
    </div>
    <div v-else-if="h.parado.value && h.avaliacao.value?.isolados" class="alert alert-info py-2 small" role="status" data-parado>
      <strong>Parou antes do fim.</strong> Este horário cumpre as regras, mas {{ h.avaliacao.value.isolados === 1 ? 'um tempo ficou sozinho e ainda se podia juntar' : `${h.avaliacao.value.isolados} tempos ficaram sozinhos e ainda se podiam juntar` }}. Para isso, gere de novo e deixe chegar ao fim.
    </div>
    <p class="small text-danger" :class="{ 'visually-hidden': !h.aviso.value.startsWith('Não dá') }" role="status" aria-live="polite" data-aviso>{{ h.mudancas.value.length ? '' : h.aviso.value }}</p>
    <div v-if="h.causas.value.length" class="alert alert-danger py-2" role="alert" data-causas>
      <strong>Não foi possível fazer o horário com estas condições.</strong>
      <ul class="mb-0"><li v-for="c in h.causas.value.slice(0, 6)" :key="c">{{ c }}</li></ul>
      <span v-if="h.causas.value.length > 6">E mais {{ h.causas.value.length - 6 }}.</span>
    </div>
    <div v-else-if="h.emChoque.value.length" class="alert alert-danger py-2" role="alert" data-choques>
      <strong>Há professores em duas turmas à mesma hora.</strong> Carregue em «Gerar de novo».
      <ul class="mb-0"><li v-for="c in h.emChoque.value.slice(0, 6)" :key="c">{{ c }}</li></ul>
      <span v-if="h.emChoque.value.length > 6">E mais {{ h.emChoque.value.length - 6 }}.</span>
    </div>
    <div v-else-if="h.espacosCheios.value.length" class="alert alert-warning py-2" role="alert" data-espacos-cheios>
      <strong>Este horário tem turmas a mais num espaço da escola.</strong> Carregue em «Gerar de novo».
      <ul class="mb-0"><li v-for="c in h.espacosCheios.value.slice(0, 6)" :key="c">{{ c }}</li></ul>
      <span v-if="h.espacosCheios.value.length > 6">E mais {{ h.espacosCheios.value.length - 6 }}.</span>
    </div>
    <div v-else-if="h.regrasNovas.value" class="alert alert-warning py-2" role="alert" data-regras-novas>
      <strong>As regras das disciplinas mudaram.</strong> {{ h.avaliacao.value.valido ? 'Este horário foi feito com as de antes.' : 'Este horário não as cumpre e já não se pode gravar.' }} Carregue em «Gerar de novo».
    </div>
    <div v-else-if="desactualizado" class="alert alert-warning py-2" role="alert" data-desactualizado>
      A distribuição, a carga horária ou as regras mudaram depois de gravar este horário. Carregue em «Gerar de novo».
    </div>
    <div v-if="h.antiga.value && h.grelha.value" class="alert alert-info py-2 small d-flex flex-wrap gap-2 align-items-center" role="status" data-antiga>
      <span class="me-auto"><strong>Este horário é novo.</strong> O gravado tinha {{ h.defeito.value }}. Grave este para ficar com ele.</span>
      <button type="button" class="btn btn-sm btn-outline-secondary" :disabled="h.aGerar.value" @click="h.verGravado()">Ver o gravado</button>
    </div>
    <div v-for="p in h.problema.value.homonimos" :key="p.nome" class="alert alert-warning py-2 small" data-homonimos>
      <strong>{{ p.nome }} tem {{ p.fichas }} fichas de professor com aulas.</strong> O horário conta-as como uma pessoa só, para não haver choques.
      Se for a mesma pessoa, passe as aulas para uma só ficha na <RouterLink :to="{ name: 'distribuicao' }">Distribuição</RouterLink>.
      Se forem duas pessoas, mude o nome de uma em <RouterLink :to="{ name: 'utilizadores' }">Utilizadores</RouterLink>.
    </div>
    <SalasHorario v-if="h.grelha.value" :problema="h.problema.value" :grelha="h.grelha.value" :ocupado="accao.ocupado.value || h.aGerar.value" @mudar="mudarSala" />

    <template v-if="h.grelha.value">
      <GrelhaHorario v-if="vista" :problema="h.problema.value" :grelha="h.grelha.value" :fixas="h.fixas.value" :horas="horasPorTurno" :bloqueada="h.aGerar.value"
                     :turma="ehProfessor ? -1 : indice" :professor="ehProfessor ? indice : -1" @fixar="h.fixar" @mover="h.mover" @por="h.porOposto" @tirar="h.tirarOposto">
        <template v-if="h.mudancas.value.length" #parado>
          <span class="small" data-mudanca>{{ h.aviso.value }}</span>
          <button type="button" class="btn btn-sm btn-light" data-anular @click="h.anular()">Anular</button>
        </template>
      </GrelhaHorario>
      <p v-if="impares && !h.avaliacao.value.isolados" class="small text-body-secondary mt-2 mb-0" data-impares>Com número ímpar de tempos, um fica sozinho: {{ impares }}.</p>
      <div v-if="h.acertar.value.length" class="alert alert-warning py-2 mt-2" role="alert" data-acertar>
        <strong>Antes de gravar, falta acertar:</strong>
        <ul class="mb-0"><li v-for="c in h.acertar.value.slice(0, 6)" :key="c">{{ c }}</li></ul>
        <span v-if="h.acertar.value.length > 6">E mais {{ h.acertar.value.length - 6 }}.</span>
      </div>

      <div class="d-flex flex-wrap gap-2 align-items-center mt-3 mb-3">
        <div v-if="h.propostas.value.length > 1" class="btn-group btn-group-sm" role="group" aria-label="Propostas de horário">
          <button v-for="(p, i) in h.propostas.value" :key="p.nome" type="button" class="btn" :class="i === h.escolhida.value ? 'btn-primary' : 'btn-outline-primary'"
                  :aria-pressed="i === h.escolhida.value" :title="h.mudaTrancada(i) ? 'Esta proposta muda uma turma trancada.' : p.texto" :disabled="h.aGerar.value || h.mudaTrancada(i)" data-proposta @click="h.escolher(i)">{{ p.nome }}</button>
        </div>
        <button v-if="h.nFixas.value" type="button" class="btn btn-sm btn-outline-secondary" :disabled="h.aGerar.value" @click="h.soltar()">
          Soltar {{ h.nFixas.value === 1 ? 'a aula fixa' : `as ${h.nFixas.value} aulas fixas` }}</button>
        <button v-if="h.nTrancadas.value > 1" type="button" class="btn btn-sm btn-outline-secondary" :disabled="h.aGerar.value" data-destrancar-todas @click="h.destrancarTodas()">
          Destrancar as {{ h.nTrancadas.value }} turmas</button>
        <fieldset v-if="professor" class="d-flex flex-wrap gap-3" :disabled="h.aGerar.value" data-dias>
          <legend class="small float-none w-auto mb-0 fs-6">Pode vir à escola</legend>
          <div v-for="(dia, d) in DIAS" :key="dia" class="form-check mb-0">
            <input :id="`h-dia-${d}`" class="form-check-input" type="checkbox" :checked="!h.indisponivel.value[professor.id]?.includes(d + 1)"
                   @change="h.mudarDia(professor.id, d + 1, $event.target.checked)" />
            <label class="form-check-label small" :for="`h-dia-${d}`">{{ dia }}</label>
          </div>
        </fieldset>
        <div class="d-flex flex-wrap gap-2 align-items-center ms-md-auto" data-pdf>
          <button type="button" class="btn btn-sm btn-outline-primary d-inline-flex align-items-center gap-2" :disabled="h.porGravar.value || h.aGerar.value || accao.ocupado.value"
                  :title="h.porGravar.value ? 'Grave o horário para o imprimir.' : null" @click="pdf(true)">
            <IconeMenu nome="imprimir" :tamanho="16" />{{ ehProfessor ? 'PDF deste professor' : 'PDF desta turma' }}</button>
          <button type="button" class="btn btn-sm btn-outline-primary d-inline-flex align-items-center gap-2" :disabled="h.porGravar.value || h.aGerar.value || accao.ocupado.value"
                  :title="h.porGravar.value ? 'Grave o horário para o imprimir.' : null" @click="pdf(false)">
            <IconeMenu nome="imprimir" :tamanho="16" />{{ ehProfessor ? 'PDF de todos os professores' : 'PDF de todas as turmas' }}</button>
        </div>
      </div>
    </template>

    <details v-if="h.problema.value.deFora.length" class="card mb-3" data-de-fora>
      <summary class="card-body py-2 small"><strong>{{ h.problema.value.deFora.length }} {{ h.problema.value.deFora.length === 1 ? 'disciplina ficou' : 'disciplinas ficaram' }} fora do horário.</strong></summary>
      <div class="card-body pt-0 small">
        <ul class="mb-1"><li v-for="d in h.problema.value.deFora" :key="d.turma + d.disciplina">{{ d.turma }}: {{ d.disciplina }} ({{ d.motivo }})</li></ul>
        <RouterLink v-if="podeDistribuir" :to="{ name: 'distribuicao', query: { sem: '1' } }">Abrir a Distribuição</RouterLink>
      </div>
    </details>
    <HorasTempos :horas="h.dados.value.horas" :sugeridas="h.dados.value.horasSugeridas" :ocupado="accao.ocupado.value" @gravar="gravarHoras" />
    <RegrasDisciplinas :turmas="h.dados.value.turmas" :ocupado="accao.ocupado.value || h.aGerar.value" @gravar="gravarRegras" />
    <EspacosEscola :turmas="h.dados.value.turmas" :espacos="h.dados.value.espacos ?? []" :ocupado="accao.ocupado.value || h.aGerar.value" @gravar="gravarEspacos" />
    <!-- Fica sempre na página: se saísse ao mudar uma aula, a página encolhia e a tabela saltava no fim do ecrã -->
    <SubstituicoesHorario v-if="h.grelha.value" :por-gravar="h.porGravar.value" :problema="h.problema.value" :grelha="h.grelha.value" :horas="horasPorTurno" />
    <details class="card mb-3" data-opcoes>
      <summary class="card-body py-2 small"><strong>Mais opções.</strong></summary>
      <div class="card-body pt-0 d-flex flex-wrap gap-3 align-items-center">
        <div class="form-check mb-0">
          <input id="h-sabado" class="form-check-input" type="checkbox" :checked="h.aulasAoSabado.value" :disabled="h.aGerar.value" @change="h.mudarSabado($event.target.checked)" />
          <label class="form-check-label small" for="h-sabado">Usar o sábado de manhã quando as aulas não cabem de segunda a sexta</label>
        </div>
        <button v-if="h.publicado.value" type="button" class="btn btn-sm btn-outline-secondary ms-md-auto" data-retirar :disabled="h.aGerar.value || accao.ocupado.value" @click="retirar">Retirar o horário publicado</button>
      </div>
    </details>
  </EstadoPedido>
</template>

<style scoped>
summary { cursor: pointer; }
</style>
