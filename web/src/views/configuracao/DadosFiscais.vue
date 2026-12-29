<script setup>
import { computed, reactive, ref, watch } from 'vue';
import { facturacao as recursoFacturacao } from '@/api/recursos/facturacao.js';
import { usePedido, useAccao } from '@/composables/usePedido.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';
import ChaveDaEscola from '@/views/configuracao/ChaveDaEscola.vue';
import RubricasFiscais from '@/views/configuracao/RubricasFiscais.vue';
import { CONDICOES_RESTAURACAO, EM_FALTA, MODOS, REGIMES_IVA, REGRAS, textoProblema } from '@/util/facturacao.js';
import { dataHora } from '@/util/formatar.js';
import { vRotulos } from '@/directivas/rotulos.js';
import { mostrarNoEcra } from '@/util/ecra.js';

// Dados fiscais (só o director, e só nas escolas com a facturação electrónica ligada): quem factura e os
// estabelecimentos, tal como estão na AGT. Sem rede não ficam na fila: gravar mais tarde podia repor dados antigos.
const SEM_FILA = { fila: false };
const { dados, carregando, erro, executar } = usePedido(() => recursoFacturacao.dadosFiscais());
const accao = useAccao();

const f = reactive({ nif: '', nomeFiscal: '', moradaFiscal: '', regimeIva: '', codigoActividade: '', adesaoAgtEm: '', modo: 'factura_recibo' });
// O que a lei deixa em dúvida: as respostas são da escola, e enquanto ninguém as mudar vale a primeira de cada lista
const PADRAO = Object.fromEntries(Object.entries(REGRAS).map(([k, r]) => [k, r.numero ? Number(Object.keys(r.opcoes)[0]) : Object.keys(r.opcoes)[0]]));
const regras = reactive({ ...PADRAO, restauracaoCondicoes: [] });
const visiveis = computed(() => Object.entries(REGRAS).filter(([, r]) => !r.cabinda || dados.value?.emCabinda));
watch(dados, (r) => {
  Object.assign(regras, { ...PADRAO, ...(r?.dados?.regras ?? {}), restauracaoCondicoes: [...(r?.dados?.regras?.restauracaoCondicoes ?? [])] });
  const d = r?.dados;
  Object.assign(f, {
    nif: d?.nif ?? '', nomeFiscal: d?.nomeFiscal ?? '', moradaFiscal: d?.moradaFiscal ?? '', regimeIva: d?.regimeIva ?? '',
    codigoActividade: d?.codigoActividade ?? '', adesaoAgtEm: d?.adesaoAgtEm ?? '', modo: d?.modo ?? 'factura_recibo',
  });
});
async function gravar() {
  const r = await accao.correr(() => recursoFacturacao.gravarDadosFiscais({ ...f, regras: { ...regras } }, undefined, SEM_FILA), 'Dados fiscais gravados.');
  if (r) dados.value = r;
}

// Estabelecimentos: o mesmo formulário cria (id null) e altera
const est = reactive({ id: null, nome: '', morada: '', codigoAgt: '' });
const aberto = ref(false);
function abrir(e = null) {
  Object.assign(est, { id: e?.id ?? null, nome: e?.nome ?? '', morada: e?.morada ?? '', codigoAgt: e?.codigoAgt ?? '' });
  aberto.value = true;
  mostrarNoEcra('est-titulo');
}
// Só os estabelecimentos e o que falta: o que o director estiver a escrever nos dados fiscais não se perde
const actualizar = ({ estabelecimentos, emFalta, chave }) => Object.assign(dados.value, { estabelecimentos, emFalta, chave });
async function recarregar() {
  try {
    actualizar(await recursoFacturacao.dadosFiscais());
  } catch { /* a alteração ficou gravada; a lista actualiza-se na próxima vez que abrir a página */ }
}
async function gravarEstabelecimento() {
  const corpo = { nome: est.nome, morada: est.morada, codigoAgt: est.codigoAgt };
  const r = await accao.correr(() => (est.id
    ? recursoFacturacao.actualizarEstabelecimento(est.id, corpo, SEM_FILA)
    : recursoFacturacao.criarEstabelecimento(corpo, undefined, SEM_FILA)), 'Estabelecimento gravado.');
  if (r) { aberto.value = false; await recarregar(); }
}
async function alternar(e) {
  const r = await accao.correr(() => recursoFacturacao.actualizarEstabelecimento(e.id, { activo: !e.activo }, SEM_FILA),
    e.activo ? 'O estabelecimento deixou de ser usado.' : 'O estabelecimento voltou a ser usado.');
  if (r) await recarregar();
}
</script>

<template>
  <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />
  <EstadoPedido :carregando="carregando" :erro="erro" @repetir="executar()">
    <template v-if="dados">
      <div class="alert alert-info small" role="note">
        <strong>Em preparação.</strong> O PJschool ainda não emite facturas e nada do que gravar aqui segue para a AGT.
        Até lá, a escola continua a facturar no programa certificado que já usa.
      </div>

      <section v-if="dados.verificacao && !dados.verificacao.integra" class="alert alert-danger" role="alert" data-verificacao>
        <h2 class="h6">Há facturas alteradas e a emissão está parada</h2>
        <p class="small">A verificação de {{ dataHora(dados.verificacao.verificadaEm) }} encontrou {{ dados.verificacao.totalProblemas === 1 ? 'um problema' : `${dados.verificacao.totalProblemas} problemas` }}.
          Até se resolver, os pagamentos registam-se sem factura. Fale já com a administração do PJschool.</p>
        <ul class="mb-0 small"><li v-for="(p, i) in dados.verificacao.problemas.slice(0, 10)" :key="i">{{ textoProblema(p) }}</li></ul>
      </section>
      <p v-else-if="dados.verificacao" class="small text-body-secondary" data-verificacao>
        Facturas verificadas a {{ dataHora(dados.verificacao.verificadaEm) }}: {{ dados.verificacao.documentos }}, sem alterações.</p>

      <section v-if="dados.emFalta.length" class="card card-body shadow-sm mb-3" aria-labelledby="t-falta" data-em-falta>
        <h2 id="t-falta" class="h6">O que falta preencher</h2>
        <ul class="mb-0 small"><li v-for="c in dados.emFalta" :key="c">{{ EM_FALTA[c] ?? c }}</li></ul>
      </section>

      <form class="card card-body shadow-sm mb-3" data-dados-fiscais @submit.prevent="gravar">
        <h2 class="h6">Quem factura</h2>
        <p class="small text-body-secondary">Escreva tudo como está no registo da escola na AGT: é o que vai sair nas facturas.</p>
        <div class="row g-2">
          <div class="col-md-4">
            <label class="form-label" for="f-nif">NIF</label>
            <input id="f-nif" v-model="f.nif" class="form-control" required maxlength="30" autocomplete="off" aria-describedby="f-nif-ajuda" />
            <div id="f-nif-ajuda" class="form-text">10 algarismos ou, em nome individual, o número do B.I.</div>
          </div>
          <div class="col-md-8">
            <label class="form-label" for="f-nome">Nome fiscal</label>
            <input id="f-nome" v-model="f.nomeFiscal" class="form-control" required minlength="3" maxlength="200" />
          </div>
          <div class="col-12">
            <label class="form-label" for="f-morada">Morada fiscal</label>
            <input id="f-morada" v-model="f.moradaFiscal" class="form-control" required minlength="5" maxlength="300" />
          </div>
          <div class="col-md-4">
            <label class="form-label" for="f-regime">Regime de IVA</label>
            <select id="f-regime" v-model="f.regimeIva" class="form-select" required aria-describedby="f-regime-ajuda">
              <option value="" disabled>Escolha…</option>
              <option v-for="(t, k) in REGIMES_IVA" :key="k" :value="k">{{ t }}</option>
            </select>
            <div id="f-regime-ajuda" class="form-text">Confirme-o com o contabilista da escola.</div>
          </div>
          <div class="col-md-4">
            <label class="form-label" for="f-cae">Código de actividade <span class="text-body-secondary small">(opcional)</span></label>
            <input id="f-cae" v-model="f.codigoActividade" class="form-control" inputmode="numeric" maxlength="5" aria-describedby="f-cae-ajuda" />
            <div id="f-cae-ajuda" class="form-text">O CAE da escola, 4 ou 5 algarismos.</div>
          </div>
          <div class="col-md-4">
            <label class="form-label" for="f-adesao">Adesão à facturação electrónica <span class="text-body-secondary small">(opcional)</span></label>
            <input id="f-adesao" v-model="f.adesaoAgtEm" type="date" class="form-control" aria-describedby="f-adesao-ajuda" />
            <div id="f-adesao-ajuda" class="form-text">O dia em que a escola aderiu no portal da AGT. Em branco, ainda não aderiu.</div>
          </div>
          <div class="col-md-8">
            <label class="form-label" for="f-modo">Como a escola vai facturar</label>
            <select id="f-modo" v-model="f.modo" class="form-select">
              <option v-for="(t, k) in MODOS" :key="k" :value="k">{{ t }}</option>
            </select>
          </div>
        </div>
        <details class="mt-3" data-regras>
          <summary class="h6">Regras que o contabilista deve confirmar</summary>
          <p class="small text-body-secondary mt-2">A lei não é clara nestes pontos, ou a resposta depende da escola. O que está escolhido é o que o PJschool usa até o mudar, e não muda as facturas que já saíram.</p>
          <div class="row g-2">
            <div v-for="[k, r] in visiveis" :key="k" class="col-md-6">
              <label class="form-label" :for="`f-regra-${k}`">{{ r.titulo }}</label>
              <select :id="`f-regra-${k}`" v-model="regras[k]" class="form-select">
                <option v-for="(t, v) in r.opcoes" :key="v" :value="r.numero ? Number(v) : v">{{ t }}</option>
              </select>
            </div>
          </div>
          <fieldset v-if="f.regimeIva === 'geral'" class="mt-3" data-condicoes>
            <legend class="form-label fs-6 mb-1">Refeições a 7%</legend>
            <p class="small text-body-secondary mb-1">Só com as quatro condições ao mesmo tempo (Código do IVA, artigo 19.º, n.º 2). Falta uma, e levam 14%.
              Marque o que o contabilista confirmar, e que a cantina conta como restauração. A escola:</p>
            <div v-for="(t, k) in CONDICOES_RESTAURACAO" :key="k" class="form-check">
              <input :id="`f-condicao-${k}`" v-model="regras.restauracaoCondicoes" class="form-check-input" type="checkbox" :value="k" />
              <label class="form-check-label" :for="`f-condicao-${k}`">{{ t }}</label>
            </div>
          </fieldset>
        </details>
        <div class="mt-3"><button type="submit" class="btn btn-primary" :disabled="accao.ocupado.value">Gravar</button></div>
      </form>

      <section class="card card-body shadow-sm" aria-labelledby="t-estabelecimentos" data-estabelecimentos>
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
          <h2 id="t-estabelecimentos" class="h6 mb-0">Estabelecimentos</h2>
          <button type="button" class="btn btn-sm btn-outline-primary" @click="abrir()">Novo estabelecimento</button>
        </div>
        <p v-if="!dados.estabelecimentos.length" class="small text-body-secondary mb-0">
          Registe cada edifício onde a escola funciona. Se for só um, chame-lhe «Sede».</p>
        <div v-else v-rotulos class="table-responsive tabela-cartoes">
          <table class="table table-sm mb-0 align-middle">
            <thead><tr><th>Nome</th><th>Morada</th><th>Código na AGT</th><th>Estado</th><th><span class="visually-hidden">Acções</span></th></tr></thead>
            <tbody>
              <tr v-for="e in dados.estabelecimentos" :key="e.id">
                <td>{{ e.nome }}</td>
                <td class="small">{{ e.morada }}</td>
                <td>{{ e.codigoAgt ?? 'Por indicar' }}</td>
                <td><span class="badge" :class="e.activo ? 'text-bg-success' : 'text-bg-secondary'">{{ e.activo ? 'Em uso' : 'Sem uso' }}</span></td>
                <td class="text-end text-nowrap">
                  <button type="button" class="btn btn-sm btn-outline-secondary me-1" @click="abrir(e)">Editar</button>
                  <button type="button" class="btn btn-sm btn-outline-secondary" :disabled="accao.ocupado.value"
                          @click="alternar(e)">{{ e.activo ? 'Deixar de usar' : 'Voltar a usar' }}</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <form v-if="aberto" class="border-top pt-3 mt-3" @submit.prevent="gravarEstabelecimento">
          <h3 id="est-titulo" class="h6">{{ est.id ? 'Editar o estabelecimento' : 'Novo estabelecimento' }}</h3>
          <div class="row g-2">
            <div class="col-md-4"><label class="form-label" for="est-nome">Nome</label>
              <input id="est-nome" v-model="est.nome" class="form-control" required minlength="2" maxlength="120" placeholder="Sede" /></div>
            <div class="col-md-8"><label class="form-label" for="est-morada">Morada</label>
              <input id="est-morada" v-model="est.morada" class="form-control" required minlength="5" maxlength="300" /></div>
            <div class="col-md-4"><label class="form-label" for="est-codigo">Código na AGT <span class="text-body-secondary small">(opcional)</span></label>
              <input id="est-codigo" v-model="est.codigoAgt" class="form-control" maxlength="20" aria-describedby="est-codigo-ajuda" />
              <div id="est-codigo-ajuda" class="form-text">O que o portal da AGT dá ao registar o estabelecimento.</div></div>
          </div>
          <div class="mt-3 d-flex gap-2">
            <button type="submit" class="btn btn-primary" :disabled="accao.ocupado.value">Gravar estabelecimento</button>
            <button type="button" class="btn btn-outline-secondary" @click="aberto = false">Cancelar</button>
          </div>
        </form>
      </section>

      <ChaveDaEscola v-if="dados.dados" :chave="dados.chave" @gravado="actualizar" />

      <RubricasFiscais :regime="dados.dados?.regimeIva" @gravado="recarregar" />
    </template>
  </EstadoPedido>
</template>
