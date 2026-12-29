<script setup>
import { computed, reactive, ref } from 'vue';
import { useRoute } from 'vue-router';
import { classes as recursoClasses } from '@/api/recursos/estrutura.js';
import { financas as recursoFinancas } from '@/api/recursos/financas.js';
import { escola as recursoEscola } from '@/api/recursos/escola.js';
import { alunos as recursoAlunos } from '@/api/recursos/alunos.js';
import { turmas as recursoTurmas } from '@/api/recursos/turmas.js';
import { usePedido, useAccao } from '@/composables/usePedido.js';
import { useAutenticacao } from '@/stores/autenticacao.js';
import { data as fData, hoje, kz, METODOS } from '@/util/formatar.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';
import BotaoApagar from '@/components/BotaoApagar.vue';
import FinancasAluno from '@/components/FinancasAluno.vue';
import FacturasDaEscola from '@/components/facturas/FacturasDaEscola.vue';
import IconeMenu from '@/components/IconeMenu.vue';
import { ligacaoWhatsApp, mensagemDevedor, nomeDoMes, textoVariacao } from '@/util/direccao.js';
import { vRotulos } from '@/directivas/rotulos.js';

const auth = useAutenticacao();
const route = useRoute();
// Preçário, gerar propinas e anular: director e subdirector administrativo
const ehDirector = computed(() => auth.administrativa);
// As facturas na AGT são só do director, e só na escola com a facturação electrónica ligada
const dadosEscola = usePedido(() => recursoEscola.obter(), { imediato: auth.perfil === 'director' });
const comFacturas = computed(() => dadosEscola.dados.value?.facturacaoElectronica === true);
const SEPARADORES = [
  { id: 'pagamentos', texto: 'Receber pagamento' }, { id: 'dividas', texto: 'Dívidas' },
  { id: 'resumo', texto: 'Relatório do mês' }, { id: 'precario', texto: 'Preçário' },
  ...(auth.perfil === 'director' ? [{ id: 'facturas', texto: 'Facturas' }] : []),
];
const separadores = computed(() => SEPARADORES.filter((s) => s.id !== 'facturas' || comFacturas.value));
const activo = ref(SEPARADORES.some((x) => x.id === route.query.separador) ? route.query.separador : 'pagamentos');
const accao = useAccao();

// ---------------------------------------------------------------- Receber pagamento
const pesquisa = ref('');
const alunoId = ref(route.query.aluno ?? '');
const procurado = ref(''); // termo da última pesquisa terminada (para dizer «nenhum aluno encontrado»)
let pedidoActual = 0;
const encontrados = usePedido(async () => {
  const termo = pesquisa.value.trim();
  const n = ++pedidoActual;
  const r = termo.length >= 2 ? await recursoAlunos.listar({ pesquisa: termo, limite: 10 }) : { dados: [] };
  if (n !== pedidoActual) return encontrados.dados.value; // chegou uma resposta mais recente
  procurado.value = termo.length >= 2 ? termo : '';
  return r;
}, { inicial: { dados: [] }, imediato: false });
let espera;
function pesquisar() {
  clearTimeout(espera);
  procurado.value = '';
  espera = setTimeout(() => encontrados.executar(), 300);
}
/** Lupa ou «Procurar» no teclado: pesquisa já e, se houver um só aluno, abre-o. */
async function procurarJa() {
  clearTimeout(espera);
  if (pesquisa.value.trim().length < 2) { procurado.value = ''; return; }
  const r = await encontrados.executar();
  if (r?.dados?.length === 1) escolher(r.dados[0]);
}
function escolher(a) {
  alunoId.value = a.id; pesquisa.value = ''; procurado.value = ''; encontrados.dados.value = { dados: [] }; activo.value = 'pagamentos';
  document.activeElement?.blur?.(); // fecha o teclado do telemóvel
}

// ---------------------------------------------------------------- Dívidas
const turmas = usePedido(() => recursoTurmas.listar(), { inicial: [] });
const turmaDividas = ref('');
const dividas = usePedido(() => recursoFinancas.dividas({ turma: turmaDividas.value || undefined }), { inicial: [] });
const totalDividas = computed(() => dividas.dados.value.reduce((s, d) => s + d.total, 0));
const escola = computed(() => auth.utilizador?.escola?.nome ?? '');
const avisoDevedor = (d) => ligacaoWhatsApp(d.encarregado?.telefoneNormalizado, mensagemDevedor(d, escola.value));
const nomeTurmaDividas = computed(() => turmas.dados.value.find((t) => t.id === turmaDividas.value)?.designacao);
const pdfDividas = () => accao.correr(() => recursoFinancas.dividasPdf(`propinas-em-atraso${nomeTurmaDividas.value ? `-${nomeTurmaDividas.value.replace(/[ªº]/g, '').normalize('NFKD').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '')}` : ''}.pdf`,
  { turma: turmaDividas.value || undefined }));

// ---------------------------------------------------------------- Resumo
const mes = ref(hoje().slice(0, 7));
const resumo = usePedido(() => recursoFinancas.relatorio({ mes: mes.value }), { imediato: activo.value === 'resumo' });
const pdfRelatorio = () => accao.correr(() => recursoFinancas.relatorioPdf(`relatorio-financeiro-${mes.value}.pdf`, { mes: mes.value }));
const percentagemDe = (v, total) => (total ? Math.round((100 * v) / total) : 0);

// ---------------------------------------------------------------- Preçário
const rubricas = usePedido(() => recursoFinancas.rubricas(), { inicial: [] });
const classes = usePedido(() => (ehDirector.value ? recursoClasses.listar() : Promise.resolve([])), { inicial: [] });
const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const ORDEM_MESES = [9, 10, 11, 12, 1, 2, 3, 4, 5, 6, 7, 8];
const TIPOS = { propina: 'Propina mensal', emolumento: 'Emolumento', outro: 'Outro' };
const vazia = () => ({ nome: '', tipo: 'propina', valor: '', classe: '', meses: [9, 10, 11, 12, 1, 2, 3, 4, 5, 6], diaVencimento: 10, multaPercentagem: 0 });
const nova = reactive(vazia());
const textoMeses = (m) => (m ?? []).slice().sort((a, b) => ORDEM_MESES.indexOf(a) - ORDEM_MESES.indexOf(b)).map((x) => MESES[x - 1]).join(', ');
async function criarRubrica() {
  const corpo = {
    nome: nova.nome, tipo: nova.tipo, valor: Number(String(nova.valor).replace(/\s/g, '').replace(',', '.')),
    ...(nova.classe ? { classe: nova.classe } : {}),
    ...(nova.tipo === 'propina' ? { meses: nova.meses, diaVencimento: Number(nova.diaVencimento), multaPercentagem: Number(nova.multaPercentagem) } : {}),
  };
  if (await accao.correr(() => recursoFinancas.criarRubrica(corpo), 'Rubrica criada.')) { Object.assign(nova, vazia()); rubricas.executar(); }
}
async function gerar(r) {
  if (!confirm(`Gerar as propinas "${r.nome}" para os alunos matriculados? Os meses já gerados não se repetem.`)) return;
  const x = await accao.correr(() => recursoFinancas.gerarCobrancas(r.id));
  if (x) accao.sucesso.value = `${x.criadas} mensalidades geradas para ${x.alunos} alunos (${x.jaExistiam} já existiam).`;
}
async function alternar(r) {
  if (await accao.correr(() => recursoFinancas.actualizarRubrica(r.id, { activa: !r.activa }))) rubricas.executar();
}
async function apagarRubrica(r) {
  await accao.correr(() => recursoFinancas.apagarRubrica(r.id), `Rubrica «${r.nome}» apagada.`);
  rubricas.executar();
}
async function mudarValor(r) {
  const t = prompt(`Novo valor de "${r.nome}" (só para as cobranças futuras):`, String(Number(r.valor)).replace('.', ','));
  if (!t) return;
  const valor = Number(t.replace(/\s/g, '').replace(',', '.'));
  if (await accao.correr(() => recursoFinancas.actualizarRubrica(r.id, { valor }), 'Valor actualizado.')) rubricas.executar();
}

function mudar(s) {
  activo.value = s;
  accao.erro.value = null;
  accao.sucesso.value = '';
  if (s === 'dividas') dividas.executar();
  if (s === 'resumo') resumo.executar();
  if (s === 'precario') rubricas.executar();
}
</script>

<template>
  <h1 class="h4 mb-3">Pagamentos</h1>
  <ul class="nav nav-tabs mb-3" role="tablist">
    <li v-for="s in separadores" :key="s.id" class="nav-item" role="presentation">
      <button type="button" class="nav-link" :class="{ active: activo === s.id }" role="tab" :aria-selected="activo === s.id" @click="mudar(s.id)">{{ s.texto }}</button>
    </li>
  </ul>
  <MensagemAccao v-if="activo !== 'pagamentos'" :erro="accao.erro.value" :sucesso="accao.sucesso.value" />

  <!-- Receber pagamento -->
  <section v-if="activo === 'pagamentos'">
    <form class="position-relative" style="max-width: 32rem" role="search" @submit.prevent="procurarJa">
      <label class="form-label" for="pg-pesquisa">Aluno</label>
      <div class="input-group">
        <input id="pg-pesquisa" v-model="pesquisa" type="search" enterkeyhint="search" class="form-control" placeholder="Nome ou n.º de processo"
               autocomplete="off" autocorrect="off" spellcheck="false" aria-describedby="pg-estado" @input="pesquisar" />
        <button type="submit" class="btn btn-primary px-3" aria-label="Procurar aluno" title="Procurar aluno">
          <span v-if="encontrados.carregando.value" class="spinner-border spinner-border-sm" aria-hidden="true"></span>
          <IconeMenu v-else nome="pesquisa" :tamanho="18" />
        </button>
      </div>
      <div v-if="encontrados.dados.value.dados.length" class="list-group position-absolute w-100 shadow" style="z-index: 10">
        <button v-for="a in encontrados.dados.value.dados" :key="a.id" type="button" class="list-group-item list-group-item-action" @click="escolher(a)">
          {{ a.nome }} <span class="small text-body-secondary">· processo {{ a.numeroProcesso }}<template v-if="a.turma"> · {{ a.turma }}</template></span>
        </button>
      </div>
      <div id="pg-estado" class="small mt-1" role="status">
        <span v-if="encontrados.erro.value" class="text-danger">Não foi possível pesquisar. Verifique a ligação e toque na lupa.</span>
        <span v-else-if="encontrados.carregando.value" class="text-body-secondary">A procurar…</span>
        <span v-else-if="procurado && !encontrados.dados.value.dados.length" class="text-warning-emphasis fw-semibold">
          Nenhum aluno encontrado com «{{ procurado }}». Experimente só uma parte do nome ou o n.º de processo.</span>
        <span v-else-if="pesquisa.trim().length === 1" class="text-body-secondary">Escreva pelo menos 2 letras.</span>
      </div>
    </form>
    <FinancasAluno v-if="alunoId" :key="alunoId" :aluno-id="alunoId" />
    <p v-else class="text-body-secondary mt-3">Procure o aluno para ver o que tem por pagar e registar o pagamento.</p>
  </section>

  <!-- Facturas na AGT -->
  <section v-else-if="activo === 'facturas'">
    <FacturasDaEscola v-if="comFacturas" @aluno="(id) => escolher({ id })" />
    <p v-else-if="dadosEscola.dados.value" class="text-body-secondary">A facturação electrónica não está ligada nesta escola.</p>
  </section>

  <!-- Dívidas -->
  <section v-else-if="activo === 'dividas'">
    <div class="d-flex flex-wrap gap-2 align-items-end mb-3">
      <div><label class="form-label small mb-0" for="dv-turma">Turma</label>
        <select id="dv-turma" v-model="turmaDividas" class="form-select form-select-sm" @change="dividas.executar()">
          <option value="">Todas</option>
          <option v-for="t in turmas.dados.value" :key="t.id" :value="t.id">{{ t.designacao }}</option>
        </select></div>
      <span class="small">{{ dividas.dados.value.length }} aluno{{ dividas.dados.value.length === 1 ? '' : 's' }} · total em atraso: <strong class="text-danger">{{ kz(totalDividas) }}</strong></span>
      <button type="button" class="btn btn-sm btn-outline-primary d-inline-flex align-items-center gap-2 ms-auto" :disabled="accao.ocupado.value || !dividas.dados.value.length" @click="pdfDividas">
        <IconeMenu nome="imprimir" :tamanho="16" />Lista em PDF
      </button>
    </div>
    <EstadoPedido :carregando="dividas.carregando.value" :erro="dividas.erro.value" :vazio="!dividas.dados.value.length" texto-vazio="Não há propinas em atraso.">
      <div v-rotulos class="table-responsive tabela-cartoes">
        <table class="table table-sm table-hover align-middle" id="devedores">
          <thead><tr><th>Aluno</th><th>Turma</th><th>Encarregado(a)</th><th class="text-center">Em atraso</th><th>Desde</th><th class="text-end">Valor</th><th></th></tr></thead>
          <tbody>
            <tr v-for="d in dividas.dados.value" :key="d.id" :data-aluno="d.nome">
              <td>{{ d.nome }} <span class="small text-body-secondary">· {{ d.numeroProcesso }}</span>
                <div class="small text-body-secondary">{{ d.descricoes }}</div></td>
              <td>{{ d.turma ?? '—' }}</td>
              <td>
                <template v-if="d.encarregado">{{ d.encarregado.nome }}
                  <a class="d-block small" :href="`tel:${d.encarregado.telefone.replace(/\s/g, '')}`">{{ d.encarregado.telefone }}</a></template>
                <span v-else class="text-body-secondary">—</span>
              </td>
              <td class="text-center">{{ d.cobrancas }}</td><td class="text-nowrap">{{ fData(d.maisAntiga) }}</td>
              <td class="text-end fw-semibold text-nowrap">{{ kz(d.total) }}</td>
              <td class="text-end text-nowrap">
                <a v-if="avisoDevedor(d)" class="btn btn-sm btn-outline-success me-1" :href="avisoDevedor(d)" target="_blank" rel="noopener"
                   :aria-label="`Mensagem ao encarregado de ${d.nome} por WhatsApp`">WhatsApp</a>
                <button type="button" class="btn btn-sm btn-outline-primary" @click="escolher(d)">Receber</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </EstadoPedido>
  </section>

  <!-- Relatório do mês -->
  <section v-else-if="activo === 'resumo'">
    <div class="d-flex flex-wrap gap-2 align-items-end mb-3">
      <div style="max-width: 12rem"><label class="form-label small mb-0" for="rs-mes">Mês</label>
        <input id="rs-mes" v-model="mes" type="month" class="form-control form-control-sm" @change="resumo.executar()" /></div>
      <button type="button" class="btn btn-sm btn-primary d-inline-flex align-items-center gap-2 ms-auto" :disabled="accao.ocupado.value" @click="pdfRelatorio">
        <IconeMenu nome="imprimir" :tamanho="16" />{{ accao.ocupado.value ? 'A preparar…' : 'Relatório em PDF' }}
      </button>
    </div>
    <EstadoPedido :carregando="resumo.carregando.value" :erro="resumo.erro.value">
      <template v-if="resumo.dados.value">
        <div class="row g-3 mb-3">
          <div class="col-12 col-md-6 col-xl-3"><div class="card shadow-sm h-100"><div class="card-body">
            <div class="small text-body-secondary">Recebido em {{ nomeDoMes(resumo.dados.value.mes) }}</div>
            <div class="fs-4 fw-semibold text-success" data-indicador="recebido">{{ kz(resumo.dados.value.totalRecebido) }}</div>
            <div class="small" :class="resumo.dados.value.variacao < 0 ? 'text-danger' : 'text-body-secondary'">{{ textoVariacao(resumo.dados.value.variacao, nomeDoMes(resumo.dados.value.mesAnterior)) }}</div>
            <div v-if="resumo.dados.value.devolvido" class="small text-body-secondary" data-devolvido>Já sem {{ kz(resumo.dados.value.devolvido.total) }} de {{ resumo.dados.value.devolvido.notas === 1 ? 'uma nota' : `${resumo.dados.value.devolvido.notas} notas` }} de crédito deste mês</div></div></div></div>
          <div class="col-6 col-md-6 col-xl-3"><div class="card shadow-sm h-100"><div class="card-body">
            <div class="small text-body-secondary">Recibos emitidos</div><div class="fs-4 fw-semibold">{{ resumo.dados.value.pagamentos }}</div>
            <div v-if="resumo.dados.value.anulados.recibos" class="small text-body-secondary">{{ resumo.dados.value.anulados.recibos }} anulado{{ resumo.dados.value.anulados.recibos === 1 ? '' : 's' }}</div></div></div></div>
          <div class="col-6 col-md-6 col-xl-3"><div class="card shadow-sm h-100"><div class="card-body">
            <div class="small text-body-secondary">Em atraso (hoje)</div><div class="fs-4 fw-semibold text-danger">{{ kz(resumo.dados.value.emAtraso) }}</div>
            <div class="small text-body-secondary">{{ resumo.dados.value.alunosEmDivida }} aluno{{ resumo.dados.value.alunosEmDivida === 1 ? '' : 's' }}</div></div></div></div>
          <div class="col-12 col-md-6 col-xl-3"><div class="card shadow-sm h-100"><div class="card-body">
            <div class="small text-body-secondary">Por cobrar (inclui a vencer)</div><div class="fs-4 fw-semibold">{{ kz(resumo.dados.value.pendente) }}</div></div></div></div>
        </div>
        <p v-if="!resumo.dados.value.porMetodo.length" class="text-body-secondary">Sem pagamentos neste mês.</p>
        <div v-else class="row g-3">
          <div v-for="bloco in [
            { titulo: 'Por forma de pagamento', linhas: resumo.dados.value.porMetodo.map((r) => ({ nome: `${METODOS[r.metodo]} (${r.pagamentos})`, total: r.total })) },
            { titulo: 'Por classe', linhas: resumo.dados.value.porClasse },
            { titulo: 'Por rubrica', linhas: resumo.dados.value.porRubrica }]" :key="bloco.titulo" class="col-12 col-lg-4">
            <div class="card shadow-sm h-100">
              <div class="card-header fw-semibold">{{ bloco.titulo }}</div>
              <ul class="list-group list-group-flush">
                <li v-for="l in bloco.linhas" :key="l.nome" class="list-group-item">
                  <div class="d-flex justify-content-between gap-2 small"><span>{{ l.nome }}</span><span class="fw-semibold text-nowrap">{{ kz(l.total) }}</span></div>
                  <div class="progress mt-1" style="height: 0.3rem" role="progressbar" :aria-label="l.nome" :aria-valuenow="percentagemDe(l.total, resumo.dados.value.totalRecebido)" aria-valuemin="0" aria-valuemax="100">
                    <div class="progress-bar bg-success" :style="{ width: `${percentagemDe(l.total, resumo.dados.value.totalRecebido)}%` }"></div>
                  </div>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </template>
    </EstadoPedido>
  </section>

  <!-- Preçário -->
  <section v-else>
    <EstadoPedido :carregando="rubricas.carregando.value" :erro="rubricas.erro.value" :vazio="!rubricas.dados.value.length"
                  texto-vazio="Ainda não há preçário para o ano lectivo activo.">
      <div v-rotulos class="table-responsive tabela-cartoes">
        <table class="table table-sm align-middle">
          <thead><tr><th>Rubrica</th><th>Tipo</th><th>Classe</th><th class="text-end">Valor</th><th>Meses · vencimento · multa</th><th v-if="ehDirector"></th></tr></thead>
          <tbody>
            <tr v-for="r in rubricas.dados.value" :key="r.id" :class="{ 'text-body-secondary': !r.activa }">
              <td>{{ r.nome }}<span v-if="!r.activa" class="badge text-bg-secondary ms-1">inactiva</span></td>
              <td>{{ TIPOS[r.tipo] }}</td><td>{{ r.classe }}</td><td class="text-end text-nowrap">{{ kz(r.valor) }}</td>
              <td class="small"><template v-if="r.tipo === 'propina'">{{ textoMeses(r.meses) }} · dia {{ r.diaVencimento }} · {{ Number(r.multaPercentagem) }}%</template><template v-else>—</template></td>
              <td v-if="ehDirector" class="text-end text-nowrap">
                <button v-if="r.tipo === 'propina' && r.activa" type="button" class="btn btn-sm btn-success me-1" :disabled="accao.ocupado.value" @click="gerar(r)">Gerar propinas</button>
                <button type="button" class="btn btn-sm btn-outline-secondary me-1" @click="mudarValor(r)">Valor</button>
                <button type="button" class="btn btn-sm btn-outline-secondary me-1" @click="alternar(r)">{{ r.activa ? 'Desactivar' : 'Activar' }}</button>
                <BotaoApagar :nome="`a rubrica ${r.nome}`" aviso="Só é possível se ainda não tiver cobranças geradas. Se já tiver, desactive-a."
                             :desactivado="accao.ocupado.value" @apagar="apagarRubrica(r)" />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </EstadoPedido>

    <form v-if="ehDirector" class="card shadow-sm mt-3" @submit.prevent="criarRubrica">
      <div class="card-header">Nova rubrica</div>
      <div class="card-body row g-2">
        <div class="col-12 col-md-4"><label class="form-label small mb-0" for="rb-nome">Nome</label>
          <input id="rb-nome" v-model="nova.nome" class="form-control form-control-sm" required minlength="3" placeholder="Ex.: Propina 7.ª classe" /></div>
        <div class="col-6 col-md-3"><label class="form-label small mb-0" for="rb-tipo">Tipo</label>
          <select id="rb-tipo" v-model="nova.tipo" class="form-select form-select-sm"><option v-for="(t, k) in TIPOS" :key="k" :value="k">{{ t }}</option></select></div>
        <div class="col-6 col-md-2"><label class="form-label small mb-0" for="rb-valor">Valor (Kz)</label>
          <input id="rb-valor" v-model="nova.valor" class="form-control form-control-sm" inputmode="decimal" required /></div>
        <div class="col-12 col-md-3"><label class="form-label small mb-0" for="rb-classe">Classe</label>
          <select id="rb-classe" v-model="nova.classe" class="form-select form-select-sm">
            <option value="">Todas as classes</option>
            <option v-for="c in classes.dados.value" :key="c.id" :value="c.id">{{ c.designacao }}</option>
          </select></div>
        <template v-if="nova.tipo === 'propina'">
          <fieldset class="col-12"><legend class="form-label small mb-1">Meses cobrados</legend>
            <div class="d-flex flex-wrap gap-3">
              <div v-for="m in ORDEM_MESES" :key="m" class="form-check form-check-inline m-0">
                <input :id="`rb-m${m}`" v-model="nova.meses" class="form-check-input" type="checkbox" :value="m" />
                <label class="form-check-label small" :for="`rb-m${m}`">{{ MESES[m - 1] }}</label>
              </div>
            </div></fieldset>
          <div class="col-6 col-md-3"><label class="form-label small mb-0" for="rb-dia">Dia de vencimento</label>
            <input id="rb-dia" v-model="nova.diaVencimento" type="number" min="1" max="28" class="form-control form-control-sm" /></div>
          <div class="col-6 col-md-3"><label class="form-label small mb-0" for="rb-multa">Multa por atraso (%)</label>
            <input id="rb-multa" v-model="nova.multaPercentagem" type="number" min="0" max="100" step="0.5" class="form-control form-control-sm" /></div>
        </template>
        <div class="col-12"><button type="submit" class="btn btn-sm btn-primary" :disabled="accao.ocupado.value || (nova.tipo === 'propina' && !nova.meses.length)">Criar</button></div>
      </div>
    </form>
  </section>
</template>
