<script setup>
import { computed, ref } from 'vue';
import { facturacao as recursoFacturacao } from '@/api/recursos/facturacao.js';
import { usePedido, useAccao } from '@/composables/usePedido.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';
import { data as fData, dataHora, kz } from '@/util/formatar.js';
import { ESTADOS_LIGACAO } from '@/util/facturacao.js';
import { vRotulos } from '@/directivas/rotulos.js';

// Facturação (RF122), só do director: liga a escola à empresa dela na PJ Facturação, com um código, e mostra os
// pagamentos que ainda não têm factura e porquê. O IVA de cada rubrica e as séries tratam-se na PJ Facturação.
const pagina = usePedido(() => recursoFacturacao.estado());
const accao = useAccao();
const f = computed(() => pagina.dados.value);
const ligada = computed(() => f.value?.estado === 'ligada');
const codigo = ref('');
const escolhido = ref('');

/** Cada acção devolve a página como ficou. Nada disto espera na fila sem rede. */
async function fazer(pedido, mensagem) {
  const r = await accao.correr(pedido, mensagem);
  if (r) pagina.dados.value = r;
  return r;
}
async function ligar() {
  if (await fazer(() => recursoFacturacao.ligar({ codigo: codigo.value.trim() }, undefined, { fila: false }), 'Escola ligada à PJ Facturação.')) codigo.value = '';
}
const escolher = () => fazer(() => recursoFacturacao.escolherEstabelecimento({ estabelecimento: escolhido.value }, { fila: false }), 'Estabelecimento escolhido.');
const tentar = () => fazer(() => recursoFacturacao.tentar({}, undefined, { fila: false }), 'Pedidos repetidos.');
function desligar() {
  if (!confirm('Desligar a escola da PJ Facturação? Os pagamentos que registar a seguir deixam de pedir factura. As facturas já passadas ficam.')) return;
  fazer(() => recursoFacturacao.desligar(), 'Escola desligada. Desligue-a também na PJ Facturação, em Programas ligados.');
}
</script>

<template>
  <h1 class="h4 mb-3">Facturação</h1>
  <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />
  <EstadoPedido :carregando="pagina.carregando.value" :erro="pagina.erro.value" @repetir="pagina.executar()">
    <template v-if="f">
      <p v-if="!f.configurada" class="alert alert-secondary">O servidor do PJschool ainda não está preparado para falar com a PJ Facturação. Fale com a administração do PJschool.</p>

      <section class="card shadow-sm mb-3" aria-labelledby="t-ligacao">
        <div class="card-header d-flex flex-wrap justify-content-between align-items-center gap-2">
          <h2 id="t-ligacao" class="h6 mb-0">Ligação à PJ Facturação</h2>
          <span class="badge" :class="ESTADOS_LIGACAO[f.estado].classe">{{ ESTADOS_LIGACAO[f.estado].texto }}</span>
        </div>
        <div class="card-body">
          <template v-if="ligada">
            <p class="mb-1"><strong>{{ f.empresa?.nome ?? 'Empresa' }}</strong><span v-if="f.empresa?.nif" class="text-body-secondary"> · NIF {{ f.empresa.nif }}</span></p>
            <p class="small text-body-secondary mb-2">Ligada desde {{ dataHora(f.ligadaEm) }}.
              <template v-if="f.estabelecimento">Facturas passadas em: {{ f.estabelecimento.nome }}.</template></p>
            <p v-if="f.falha" class="alert alert-warning py-2">{{ f.falha }}</p>
            <p v-if="f.situacao?.ensaio" class="alert alert-info py-2">A empresa está em ensaio: as facturas não têm valor fiscal.</p>
            <div v-if="f.situacao && !f.situacao.podeFacturar" class="alert alert-warning py-2">
              A empresa ainda não pode facturar. Falta, na PJ Facturação:
              <ul class="mb-0"><li v-for="x in f.situacao.emFalta" :key="x">{{ x }}</li></ul>
            </div>
            <p v-if="f.situacao?.rubricasSemIva" class="alert alert-warning py-2">
              {{ f.situacao.rubricasSemIva === 1 ? 'Há 1 rubrica' : `Há ${f.situacao.rubricasSemIva} rubricas` }} sem IVA escolhido. Escolha-o na PJ Facturação, em Artigos: até lá, os pagamentos delas ficam à espera.</p>

            <form v-if="!f.estabelecimento || f.estabelecimentos.length > 1" class="row g-2 align-items-end mb-3" @submit.prevent="escolher">
              <div class="col-sm-8 col-md-5">
                <label class="form-label" for="fc-loja">{{ f.estabelecimento ? 'Mudar o estabelecimento' : 'Em que estabelecimento se passam as facturas desta escola?' }}</label>
                <select id="fc-loja" v-model="escolhido" class="form-select" required>
                  <option value="" disabled>Escolha…</option>
                  <option v-for="e in f.estabelecimentos" :key="e.id" :value="e.id">{{ e.nome }}{{ e.pronto ? '' : ' (por preparar)' }}</option>
                </select>
              </div>
              <div class="col-auto"><button type="submit" class="btn btn-primary" :disabled="!escolhido || accao.ocupado.value">Escolher</button></div>
            </form>
            <button type="button" class="btn btn-sm btn-outline-danger" :disabled="accao.ocupado.value" @click="desligar">Desligar</button>
          </template>

          <template v-else>
            <p v-if="f.estado === 'cortada'" class="alert alert-danger py-2">A escola foi desligada na PJ Facturação a {{ dataHora(f.desligadaEm) }}. Os pagamentos continuam a guardar-se e facturam-se quando a voltar a ligar.</p>
            <p v-else-if="f.estado === 'desligada'" class="small text-body-secondary">Desligada desde {{ dataHora(f.desligadaEm) }}. Os pagamentos registam-se sem factura.</p>
            <p v-else class="small text-body-secondary">Depois de ligada, cada pagamento que registar sai com factura, sem escrever nada duas vezes.</p>
            <ol class="small">
              <li>Na PJ Facturação, abra a empresa da escola e entre em <strong>Programas ligados</strong>.</li>
              <li>Peça um código para o PJschool. Dura 10 minutos.</li>
              <li>Escreva-o aqui.</li>
            </ol>
            <form class="row g-2 align-items-end" @submit.prevent="ligar">
              <div class="col-sm-6 col-md-4">
                <label class="form-label" for="fc-codigo">Código</label>
                <input id="fc-codigo" v-model="codigo" class="form-control text-uppercase" autocomplete="off" autocapitalize="characters" spellcheck="false" minlength="8" maxlength="20" placeholder="K7QF-2MXA" required />
              </div>
              <div class="col-auto"><button type="submit" class="btn btn-primary" :disabled="!f.configurada || accao.ocupado.value">Ligar</button></div>
            </form>
          </template>
        </div>
      </section>

      <section class="card shadow-sm mb-3" aria-labelledby="t-espera">
        <div class="card-header d-flex flex-wrap justify-content-between align-items-center gap-2">
          <h2 id="t-espera" class="h6 mb-0">À espera da PJ Facturação</h2>
          <button v-if="ligada && f.espera.porEnviar" type="button" class="btn btn-sm btn-outline-primary" :disabled="accao.ocupado.value" @click="tentar">Tentar agora</button>
        </div>
        <p v-if="!f.espera.porEnviar" class="card-body mb-0 small text-body-secondary">Nada à espera: todos os pagamentos pedidos já têm resposta.</p>
        <template v-else>
          <p v-if="f.espera.atrasados" class="alert alert-warning m-3 mb-0 py-2">{{ f.espera.atrasados === 1 ? '1 espera' : `${f.espera.atrasados} esperam` }} há mais de 3 dias. A lei dá até ao 5.º dia útil para passar a factura.</p>
          <div v-rotulos class="table-responsive tabela-cartoes">
            <table class="table align-middle small mb-0">
              <thead><tr><th>Recibo</th><th>Aluno</th><th>Falta</th><th class="text-end">Valor</th><th>Desde</th><th>Porquê</th></tr></thead>
              <tbody>
                <tr v-for="p in f.espera.itens" :key="p.id" :class="{ 'table-warning': p.atrasado }">
                  <td><RouterLink :to="{ name: 'aluno', params: { id: p.alunoId } }">{{ p.recibo }}</RouterLink></td>
                  <td>{{ p.aluno }}</td>
                  <td>{{ p.tipo === 'factura' ? 'Factura' : 'Nota de crédito' }}</td>
                  <td class="text-end">{{ kz(p.valor) }}</td>
                  <td>{{ dataHora(p.desde) }}</td>
                  <td>{{ p.falha ?? 'Ainda não chegou a vez dele.' }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-if="f.espera.porEnviar > f.espera.itens.length" class="card-body small text-body-secondary mb-0">E mais {{ f.espera.porEnviar - f.espera.itens.length }}.</p>
        </template>
      </section>

      <p v-if="f.conferencia" class="small" :class="f.conferencia.emFalta.length ? 'text-danger' : 'text-body-secondary'" data-conferencia>
        Conferência de {{ fData(f.conferencia.dia) }}:
        <template v-if="f.conferencia.emFalta.length">não batem certo com a PJ Facturação {{ f.conferencia.emFalta.join(', ') }}.</template>
        <template v-else>os {{ f.conferencia.documentos }} documentos dos dois programas são iguais.</template>
      </p>
    </template>
  </EstadoPedido>
</template>
