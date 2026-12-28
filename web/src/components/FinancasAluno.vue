<script setup>
import { computed, reactive, ref, watch } from 'vue';
import { api } from '@/api/cliente.js';
import { financas as recursoFinancas } from '@/api/recursos/financas.js';
import { usePedido, useAccao } from '@/composables/usePedido.js';
import { useAutenticacao } from '@/stores/autenticacao.js';
import { facturasDe, IMPEDIMENTOS, MOTIVO_MAXIMO, nomeFactura, nomeTipo, situacaoFactura, textoSemFactura } from '@/util/facturacao.js';
import { data as fData, hoje, kz, METODOS } from '@/util/formatar.js';
import { nomeDoMes } from '@/util/direccao.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';
import JanelaNotaCredito from '@/components/facturas/JanelaNotaCredito.vue';
import ReciboProvisorio from '@/components/ReciboProvisorio.vue';
import { usePorEnviar } from '@/offline/porEnviar.js';
import { cobrancasPorEnviar, codigoProvisorio, dadosReciboProvisorio } from '@/util/reciboProvisorio.js';
import { vRotulos } from '@/directivas/rotulos.js';

// Ficha financeira de um aluno: propinas e emolumentos, registo de pagamentos e recibos
const props = defineProps({ alunoId: { type: String, required: true } });
// A ficha do aluno mostra a dívida no separador «Pagamentos»
const emit = defineEmits(['totais']);
const auth = useAutenticacao();
// Anular cobranças e recibos: director e subdirector administrativo
const ehDirector = computed(() => auth.administrativa);
// Com factura, só depois de a AGT responder: até lá não se sabe o que há para desfazer
const podeAnular = (p) => ehDirector.value && p.estado === 'valido' && (!facturacao.value || facturasDe(p).every((f) => ['valido', 'anulado', 'rejeitado'].includes(f.estado)));
// Devolver parte de uma factura é só do director
const podeDevolver = (p, f) => auth.perfil === 'director' && Boolean(facturacao.value) && p.estado === 'valido' && f?.estado === 'valido';
const aDevolver = ref(null);
function notaPassada(nota) {
  aDevolver.value = null;
  accao.erro.value = null;
  accao.sucesso.value = `Nota de crédito ${nota.numero} passada.`;
  ficha.executar();
}
const accao = useAccao();
const ficha = usePedido(() => recursoFinancas.fichaDoAluno(props.alunoId));
watch(() => ficha.dados.value?.totais, (t) => { if (t) emit('totais', t); });
const rubricas = usePedido(() => recursoFinancas.rubricas(), { inicial: [] });
const emolumentos = computed(() => rubricas.dados.value.filter((r) => r.tipo !== 'propina' && r.activa));

const escolhidas = ref([]);
const metodo = ref('numerario');
const referencia = ref('');
const dataPagamento = ref(hoje());
watch(() => props.alunoId, () => { escolhidas.value = []; limparFactura(); ficha.executar(); });

// Facturação electrónica: só vem na ficha das escolas que já facturam pelo PJschool. Nas outras, nada disto aparece
const facturacao = computed(() => ficha.dados.value?.facturacao ?? null);
const variosEstabelecimentos = computed(() => (facturacao.value?.estabelecimentos.length ?? 0) > 1);
const estabelecimento = ref('');
const nifCliente = ref('');
// A factura que o encarregado já tem: em papel, de quando houve uma avaria, ou num duplicado, se se perdeu ao repor uma cópia da base
const anterior = reactive({ origem: '', serie: '', numero: '', data: '', autorizacao: '' });
const podeTrazer = computed(() => Boolean(facturacao.value?.aceitaPapel || facturacao.value?.aceitaDuplicado));
function limparFactura() {
  nifCliente.value = '';
  Object.assign(anterior, { origem: '', serie: '', numero: '', data: '', autorizacao: '' });
}
const facturaAnterior = () => (anterior.origem ? { origem: anterior.origem, numero: anterior.numero.trim(), data: anterior.data,
  ...(anterior.origem === 'M' ? { serie: anterior.serie.trim(), autorizacao: anterior.autorizacao.trim() } : {}) } : undefined);
const daFactura = () => (facturacao.value ? {
  facturaAnterior: facturaAnterior(),
  estabelecimento: (variosEstabelecimentos.value && estabelecimento.value) || undefined,
  nifCliente: nifCliente.value.trim() || undefined,
} : {});
const textoFactura = (f) => `${nomeTipo(f.numero)} ${f.numero}${f.semValorFiscal ? ' (ensaio, sem valor fiscal)' : ''}`;
const textoRecuperada = (p) => `Factura-recibo ${p.facturaRecuperada}, a do duplicado: a AGT já a tinha`;

const pendentes = computed(() => ficha.dados.value?.cobrancas.filter((c) => c.estado === 'pendente') ?? []);
const outras = computed(() => ficha.dados.value?.cobrancas.filter((c) => c.estado !== 'pendente') ?? []);
// Multa prevista na data escolhida (a API calcula a definitiva)
const totalEscolhido = computed(() => pendentes.value.filter((c) => escolhidas.value.includes(c.id))
  .reduce((s, c) => s + c.valor + (dataPagamento.value > c.vencimento ? c.multaPrevista : 0), 0));

// ---------------------------------------------------------------- Pagamentos feitos sem internet
// Ficam na fila do telemóvel: as cobranças que levam aparecem «por enviar» (não se pagam duas vezes) e cada um tem
// o seu recibo provisório, feito no telemóvel. O recibo definitivo sai quando o pagamento chegar ao servidor.
const { itens: pagamentosNaFila, actualizar: actualizarFila } = usePorEnviar(() => [`/alunos/${props.alunoId}/pagamentos`]);
const naFila = computed(() => cobrancasPorEnviar(pagamentosNaFila.value));
const reciboProvisorio = ref(null);
function imprimirProvisorio(item) {
  const a = ficha.dados.value?.aluno ?? {};
  reciboProvisorio.value?.imprimir(dadosReciboProvisorio(item, ficha.dados.value?.cobrancas ?? [], {
    escola: auth.utilizador?.escola?.nome ?? '', aluno: a.nome ?? '', numeroProcesso: a.numeroProcesso ?? a.numero_processo ?? '',
    operador: auth.utilizador?.nome ?? '', naoServeDeFactura: Boolean(facturacao.value),
  }));
}
// Quando o pagamento chega ao servidor, a ficha (com o recibo definitivo) volta a ser pedida
let antes = 0;
watch(() => pagamentosNaFila.value.length, (n) => { if (n < antes) ficha.executar(); antes = n; });

const nomeRecibo = (p) => `recibo-${p.numeroTexto.replace('/', '-')}.pdf`;
const recibo = (p) => accao.correr(() => recursoFinancas.reciboPdf(p.id, nomeRecibo(p)));
const imprimirFactura = (f, formato) => accao.correr(() => recursoFinancas.facturaPdf(f.id, nomeFactura(f.numero, formato), undefined, { formato }));

async function pagar() {
  const corpo = { cobrancas: escolhidas.value, metodo: metodo.value, referencia: referencia.value || undefined, dataPagamento: dataPagamento.value, ...daFactura() };
  const p = await accao.correr(() => recursoFinancas.registarPagamento(props.alunoId, corpo));
  if (p) {
    accao.sucesso.value = `Pagamento registado: recibo n.º ${p.numeroTexto}.${facturasDe(p).map((f) => ` ${textoFactura(f)}.`).join('')}${p.semFactura ? ` ${textoSemFactura(p.semFactura)}.` : ''}${p.facturaRecuperada ? ` ${textoRecuperada(p)}.` : ''}`;
    escolhidas.value = [];
    referencia.value = '';
    limparFactura();
    await ficha.executar();
    // Com factura, é ela que se entrega: o recibo fica como comprovativo interno e só sai se o pedirem
    if (!p.factura) await recursoFinancas.reciboPdf(p.id, nomeRecibo(p)).catch(() => {});
  } else if (accao.sucesso.value) {
    // Sem internet: ficou na fila (o recibo definitivo sai quando for enviado); limpa a escolha para não pagar duas
    // vezes e entrega já o recibo provisório
    escolhidas.value = [];
    referencia.value = '';
    limparFactura();
    await actualizarFila();
    const ultimo = [...pagamentosNaFila.value].sort((a, b) => b.criadoEm - a.criadoEm)[0];
    if (ultimo) imprimirProvisorio(ultimo);
  }
}

const emolumento = ref('');
async function cobrar() {
  const r = await accao.correr(() => recursoFinancas.criarCobranca(props.alunoId, { rubrica: emolumento.value }), 'Cobrança acrescentada.');
  if (r) { emolumento.value = ''; ficha.executar(); }
}

async function anular(tipo, item) {
  const comNota = tipo === 'pagamento' && Boolean(facturacao.value) ? facturasDe(item).filter((f) => f.estado === 'valido') : [];
  const saem = comNota.length > 1 ? `, e sai uma nota de crédito por cada uma das ${comNota.length} facturas, pelo que ainda vale` : comNota.length ? `, e sai uma nota de crédito que anula a factura ${comNota[0].numero}` : '';
  const motivo = prompt(tipo === 'pagamento'
    ? `Anular o recibo n.º ${item.numeroTexto}? As cobranças voltam a ficar por pagar${saem}. Indique o motivo${comNota.length ? ` (até ${MOTIVO_MAXIMO} caracteres, vai para a AGT)` : ''}:`
    : `Anular "${item.descricao}" (isenção, erro…)? Indique o motivo:`);
  if (!motivo || motivo.trim().length < 3) return;
  const caminho = tipo === 'pagamento' ? `/pagamentos/${item.id}/anular` : `/cobrancas/${item.id}/anular`;
  const r = await accao.correr(() => api.post(caminho, { motivo: motivo.trim() }), tipo === 'pagamento' ? 'Recibo anulado.' : 'Cobrança anulada.');
  const notas = r?.notasCredito ?? [r?.notaCredito].filter(Boolean);
  if (notas.length) accao.sucesso.value = `Recibo anulado. ${notas.length === 1 ? 'Saiu a nota de crédito' : 'Saíram as notas de crédito'} ${notas.map((n) => n.numero).join(', ')}.`;
  if (r) ficha.executar();
}
const ESTADOS = { paga: 'text-bg-success', anulada: 'text-bg-secondary' };
</script>

<template>
  <div class="card shadow-sm mt-3">
    <div class="card-header d-flex flex-wrap justify-content-between gap-2">
      <span>Propinas e pagamentos</span>
      <span v-if="ficha.dados.value" class="small">
        Em dívida: <strong :class="{ 'text-danger': ficha.dados.value.totais.emAtraso > 0 }">{{ kz(ficha.dados.value.totais.emAtraso) }}</strong>
        · Por pagar: {{ kz(ficha.dados.value.totais.pendente) }} · Pago: {{ kz(ficha.dados.value.totais.pago) }}
      </span>
    </div>
    <div class="card-body">
      <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />
      <EstadoPedido :carregando="ficha.carregando.value" :erro="ficha.erro.value">
        <template v-if="ficha.dados.value">
          <h3 class="h6">Por pagar</h3>
          <p v-if="!pendentes.length" class="small text-body-secondary">Nada por pagar.</p>
          <form v-else @submit.prevent="pagar">
            <div v-rotulos="1" class="table-responsive tabela-cartoes">
              <table class="table table-sm align-middle small mb-2">
                <thead><tr><th scope="col"><span class="visually-hidden">Escolher</span></th><th>Descrição</th><th>Vencimento</th><th class="text-end">Valor</th><th class="text-end">Multa</th><th v-if="ehDirector"></th></tr></thead>
                <tbody>
                  <tr v-for="c in pendentes" :key="c.id" :class="{ 'table-danger': c.emAtraso }">
                    <td><input :id="`cb-${c.id}`" v-model="escolhidas" class="form-check-input" type="checkbox" :value="c.id" :disabled="naFila.has(c.id)" /></td>
                    <td><label :for="`cb-${c.id}`">{{ c.descricao }}</label>
                      <span v-if="naFila.has(c.id)" class="badge text-bg-info ms-1">pagamento por enviar</span></td>
                    <td>{{ fData(c.vencimento) }}<span v-if="c.emAtraso" class="badge text-bg-danger ms-1">em atraso</span></td>
                    <td class="text-end">{{ kz(c.valor) }}</td>
                    <td class="text-end">{{ c.multaPrevista ? kz(c.multaPrevista) : '—' }}</td>
                    <td v-if="ehDirector" class="text-end"><button type="button" class="btn btn-sm btn-link text-danger p-0" @click="anular('cobranca', c)">Anular</button></td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div v-if="facturacao" class="row g-2 mb-2" data-facturacao>
              <div v-if="facturacao.emissaoParada" class="col-12 small text-warning-emphasis" data-emissao-parada>
                {{ IMPEDIMENTOS[facturacao.impedimento] ?? IMPEDIMENTOS.emissao_parada }} O pagamento fica registado e factura-se quando ela voltar.</div>
              <div v-else-if="facturacao.contingencia" class="col-12 small text-warning-emphasis" data-contingencia>
                A AGT não está a responder. A factura sai em contingência, com essa indicação no papel, e segue quando ela voltar.</div>
              <div v-if="variosEstabelecimentos" class="col-12 col-md-6"><label class="form-label small mb-0" for="pg-estabelecimento">Onde foi pago</label>
                <select id="pg-estabelecimento" v-model="estabelecimento" class="form-select form-select-sm" required>
                  <option value="" disabled>Escolha…</option>
                  <option v-for="e in facturacao.estabelecimentos" :key="e.id" :value="e.id">{{ e.nome }}</option>
                </select></div>
              <div v-if="facturacao.cliente.nif" class="col-12 small">Factura em nome de {{ facturacao.cliente.nome }}, NIF {{ facturacao.cliente.nif }}.</div>
              <div v-else-if="facturacao.cliente.aceitaNif" class="col-12 col-md-6"><label class="form-label small mb-0" for="pg-nif">NIF de {{ facturacao.cliente.nome }} (opcional)</label>
                <input id="pg-nif" v-model="nifCliente" class="form-control form-control-sm" maxlength="30" autocomplete="off" aria-describedby="pg-nif-ajuda" />
                <div id="pg-nif-ajuda" class="form-text">Sem NIF, sai como consumidor final. Confirme-o bem: depois da primeira factura não muda.</div></div>
              <fieldset v-if="podeTrazer" class="col-12" data-factura-anterior>
                <label class="form-label small mb-0" for="pg-anterior">O encarregado já tem a factura deste pagamento?</label>
                <select id="pg-anterior" v-model="anterior.origem" class="form-select form-select-sm">
                  <option value="">Não, sai agora</option>
                  <option v-if="facturacao.aceitaPapel" value="M">Sim, foi passada em papel durante uma avaria</option>
                  <option v-if="facturacao.aceitaDuplicado" value="D">Sim, é do PJschool e perdeu-se: tenho o duplicado</option>
                </select>
                <div v-if="anterior.origem" class="row g-2 mt-0">
                  <div v-if="anterior.origem === 'M'" class="col-6 col-md-4"><label class="form-label small mb-0" for="pg-ant-serie">Série do papel</label>
                    <input id="pg-ant-serie" v-model="anterior.serie" class="form-control form-control-sm" maxlength="60" required autocomplete="off" /></div>
                  <div class="col-6 col-md-4"><label class="form-label small mb-0" for="pg-ant-numero">{{ anterior.origem === 'M' ? 'Número do papel' : 'Número da factura' }}</label>
                    <input id="pg-ant-numero" v-model="anterior.numero" class="form-control form-control-sm" maxlength="80" required autocomplete="off"
                           :placeholder="anterior.origem === 'D' ? 'FR FRA1/43' : ''" /></div>
                  <div v-if="anterior.origem === 'M'" class="col-12 col-md-6"><label class="form-label small mb-0" for="pg-ant-autorizacao">Número da autorização da AGT</label>
                    <input id="pg-ant-autorizacao" v-model="anterior.autorizacao" class="form-control form-control-sm" maxlength="60" required autocomplete="off" aria-describedby="pg-ant-autorizacao-ajuda" />
                    <div id="pg-ant-autorizacao-ajuda" class="form-text">Está impresso no bloco: só valem os que a AGT autorizou.</div></div>
                  <div class="col-6 col-md-4"><label class="form-label small mb-0" for="pg-ant-data">Data que lá está</label>
                    <input id="pg-ant-data" v-model="anterior.data" type="date" class="form-control form-control-sm" :max="hoje()" required /></div>
                </div>
              </fieldset>
            </div>
            <div class="row g-2 align-items-end">
              <div class="col-6 col-md-3"><label class="form-label small mb-0" for="pg-metodo">Forma de pagamento</label>
                <select id="pg-metodo" v-model="metodo" class="form-select form-select-sm">
                  <option v-for="(t, k) in METODOS" :key="k" :value="k">{{ t }}</option>
                </select></div>
              <div class="col-6 col-md-3"><label class="form-label small mb-0" for="pg-ref">Referência (opcional)</label>
                <input id="pg-ref" v-model="referencia" class="form-control form-control-sm" maxlength="60" placeholder="N.º do talão…" /></div>
              <div class="col-6 col-md-2"><label class="form-label small mb-0" for="pg-data">Data</label>
                <input id="pg-data" v-model="dataPagamento" type="date" class="form-control form-control-sm" :max="hoje()" required /></div>
              <div class="col-6 col-md-4">
                <button type="submit" class="btn btn-sm btn-success w-100" :disabled="!escolhidas.length || accao.ocupado.value">
                  Registar pagamento<template v-if="escolhidas.length"> · {{ kz(totalEscolhido) }}</template>
                </button></div>
            </div>
          </form>

          <div v-if="emolumentos.length" class="d-flex flex-wrap gap-2 align-items-end mt-3">
            <div><label class="form-label small mb-0" for="pg-emol">Cobrar emolumento</label>
              <select id="pg-emol" v-model="emolumento" class="form-select form-select-sm">
                <option value="">—</option>
                <option v-for="r in emolumentos" :key="r.id" :value="r.id">{{ r.nome }} · {{ kz(r.valor) }}</option>
              </select></div>
            <button type="button" class="btn btn-sm btn-outline-primary" :disabled="!emolumento || accao.ocupado.value" @click="cobrar">Acrescentar</button>
          </div>

          <template v-if="pagamentosNaFila.length">
            <h3 class="h6 mt-4">Pagamentos por enviar</h3>
            <ul class="list-group mb-2" data-pagamentos-por-enviar>
              <li v-for="i in pagamentosNaFila" :key="i.id" class="list-group-item d-flex flex-wrap justify-content-between align-items-center gap-2">
                <span>
                  <strong>Recibo provisório {{ codigoProvisorio(i.id) }}</strong>
                  <span v-if="i.estado === 'erro'" class="badge text-bg-danger ms-1">Recusado</span>
                  <span v-else class="badge text-bg-light ms-1">Por enviar</span>
                  <span class="small text-body-secondary d-block">{{ fData(i.corpo?.dataPagamento) }} · {{ METODOS[i.corpo?.metodo] }}</span>
                  <span v-if="i.erro" class="small text-danger d-block">{{ i.erro }}</span>
                </span>
                <button type="button" class="btn btn-sm btn-outline-primary" @click="imprimirProvisorio(i)">Recibo provisório</button>
              </li>
            </ul>
          </template>

          <h3 class="h6 mt-4">Recibos</h3>
          <p v-if="!ficha.dados.value.pagamentos.length" class="small text-body-secondary">Ainda não há pagamentos.</p>
          <ul v-else class="list-group">
            <li v-for="p in ficha.dados.value.pagamentos" :key="p.id" class="list-group-item d-flex flex-wrap justify-content-between align-items-center gap-2">
              <span>
                <strong :class="{ 'text-decoration-line-through': p.estado === 'anulado' }">Recibo n.º {{ p.numeroTexto }} · {{ kz(p.valorTotal) }}</strong>
                <span v-if="p.estado === 'anulado'" class="badge text-bg-secondary ms-1" :title="p.anuladoMotivo">anulado</span>
                <span class="small text-body-secondary d-block">{{ fData(p.dataPagamento) }} · {{ METODOS[p.metodo] }} · {{ p.itens.map((i) => i.descricao).join(', ') }}</span>
                <span v-if="p.factura" class="small d-block" data-factura>{{ textoFactura(p.factura) }}</span>
                <span v-if="p.factura && situacaoFactura(p.factura)" class="small d-block text-warning-emphasis" data-situacao-factura>{{ situacaoFactura(p.factura) }}</span>
                <span v-for="n in p.factura?.notasCredito ?? []" :key="n.id" class="small d-block" data-nota>Nota de crédito {{ n.numero }} · {{ kz(n.total) }}
                  <template v-if="n.estado === 'rejeitado'">· recusada pela AGT</template>
                  <button v-else type="button" class="btn btn-sm btn-link p-0 ms-1 align-baseline" :aria-label="`Nota de crédito ${n.numero} em PDF`" :disabled="accao.ocupado.value" @click="imprimirFactura(n, 'a4')">PDF</button></span>
                <span v-if="p.factura?.regista" class="small d-block" data-regista>Regista a {{ p.factura.regista }}</span>
                <span v-if="p.factura?.contingencia" class="small d-block text-warning-emphasis">Emitida em contingência</span>
                <!-- As outras facturas do mesmo pagamento: a de adiantamento e uma por cada mês dela que já começou -->
                <span v-for="f in p.outrasFacturas ?? []" :key="f.id" class="small d-block" data-outra-factura>{{ textoFactura(f) }}<template v-if="f.mes"> · {{ nomeDoMes(f.mes) }}</template> · {{ kz(f.total) }}
                  <template v-if="f.estado === 'anulado'">· anulada</template><template v-else-if="f.estado === 'rejeitado'">· {{ situacaoFactura(f) }}</template>
                  <button v-if="f.estado !== 'rejeitado'" type="button" class="btn btn-sm btn-link p-0 ms-1 align-baseline" :aria-label="`Factura ${f.numero} em A4`" :disabled="accao.ocupado.value" @click="imprimirFactura(f, 'a4')">PDF</button>
                  <button v-if="podeDevolver(p, f)" type="button" class="btn btn-sm btn-link p-0 ms-1 align-baseline" :aria-label="`Devolver parte da factura ${f.numero}`" @click="aDevolver = f.id">Devolver parte</button>
                  <span v-for="n in f.notasCredito ?? []" :key="n.id" class="d-block ps-3">Nota de crédito {{ n.numero }} · {{ kz(n.total) }}<template v-if="n.mes"> · abate {{ nomeDoMes(n.mes) }}</template>
                    <template v-if="n.estado === 'rejeitado'">· recusada pela AGT</template>
                    <button v-else type="button" class="btn btn-sm btn-link p-0 ms-1 align-baseline" :aria-label="`Nota de crédito ${n.numero} em PDF`" :disabled="accao.ocupado.value" @click="imprimirFactura(n, 'a4')">PDF</button></span></span>
                <span v-if="p.facturaRecuperada" class="small d-block" data-recuperada>{{ textoRecuperada(p) }}</span>
                <span v-if="p.semFactura" class="small d-block text-warning-emphasis" data-sem-factura>{{ textoSemFactura(p.semFactura) }}</span>
              </span>
              <span class="d-flex flex-wrap gap-2">
                <template v-if="p.factura && p.factura.estado !== 'rejeitado'">
                  <button type="button" class="btn btn-sm btn-primary" :aria-label="`Factura ${p.factura.numero} em A4`" :disabled="accao.ocupado.value" data-factura-a4 @click="imprimirFactura(p.factura, 'a4')">Factura A4</button>
                  <button type="button" class="btn btn-sm btn-primary" :aria-label="`Factura ${p.factura.numero} em talão`" :disabled="accao.ocupado.value" data-factura-talao @click="imprimirFactura(p.factura, 'talao')">Talão</button>
                </template>
                <button type="button" class="btn btn-sm btn-outline-primary" @click="recibo(p)">{{ p.factura ? 'Recibo interno' : 'PDF' }}</button>
                <button v-if="podeDevolver(p, p.factura)" type="button" class="btn btn-sm btn-outline-secondary" :aria-label="`Devolver parte da factura ${p.factura.numero}`" data-devolver @click="aDevolver = p.factura.id">Devolver parte</button>
                <button v-if="podeAnular(p)" type="button" class="btn btn-sm btn-outline-danger" @click="anular('pagamento', p)">Anular</button>
              </span>
            </li>
          </ul>

          <details v-if="outras.length" class="mt-3 small">
            <summary>Cobranças pagas e anuladas ({{ outras.length }})</summary>
            <ul class="list-unstyled mt-2 mb-0">
              <li v-for="c in outras" :key="c.id">
                <span class="badge me-1" :class="ESTADOS[c.estado]">{{ c.estado }}</span>{{ c.descricao }} · {{ kz(c.valor) }}
                <span v-if="c.anuladaMotivo" class="text-body-secondary"> · {{ c.anuladaMotivo }}</span>
              </li>
            </ul>
          </details>
        </template>
      </EstadoPedido>
    </div>
    <JanelaNotaCredito :factura-id="aDevolver" @fechar="aDevolver = null" @passada="notaPassada" />
    <ReciboProvisorio ref="reciboProvisorio" />
  </div>
</template>
