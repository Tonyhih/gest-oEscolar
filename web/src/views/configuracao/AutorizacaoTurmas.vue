<script setup>
import { escola as recursoEscola } from '@/api/recursos/escola.js';
import { usePedido, useAccao } from '@/composables/usePedido.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';

// Permissões (só o director): os subdirectores criam turmas só se o director os autorizar (ligado por omissão).
// Antes ficava no topo da página Turmas; é uma escolha feita uma vez, por isso está aqui.
const escola = usePedido(() => recursoEscola.obter(), { inicial: null });
const autorizacao = useAccao();
async function autorizar(chave, valor) {
  const r = await autorizacao.correr(() => recursoEscola.gravarAutorizacaoTurmas({ [chave]: valor }),
    `${chave === 'pedagogico' ? 'Subdirector pedagógico' : 'Subdirector administrativo'}: ${valor ? 'pode' : 'já não pode'} criar turmas.`);
  if (r) escola.dados.value = { ...escola.dados.value, subpedagogicoCriaTurmas: r.pedagogico, subadministrativoCriaTurmas: r.administrativo };
  else escola.executar();
}
</script>

<template>
  <MensagemAccao :erro="autorizacao.erro.value" :sucesso="autorizacao.sucesso.value" />
  <EstadoPedido :carregando="escola.carregando.value" :erro="escola.erro.value" @repetir="escola.executar()">
    <section v-if="escola.dados.value" class="card card-body shadow-sm" aria-labelledby="t-autorizacao" data-autorizacao-turmas>
      <h2 id="t-autorizacao" class="h6">Quem pode criar turmas, além de si</h2>
      <div class="d-flex flex-wrap align-items-center gap-3">
        <div class="form-check form-switch mb-0">
          <input id="aut-ped" class="form-check-input" type="checkbox" role="switch" :checked="escola.dados.value.subpedagogicoCriaTurmas"
                 :disabled="autorizacao.ocupado.value" @change="autorizar('pedagogico', $event.target.checked)" />
          <label class="form-check-label" for="aut-ped">Subdirector pedagógico</label>
        </div>
        <div class="form-check form-switch mb-0">
          <input id="aut-adm" class="form-check-input" type="checkbox" role="switch" :checked="escola.dados.value.subadministrativoCriaTurmas"
                 :disabled="autorizacao.ocupado.value" @change="autorizar('administrativo', $event.target.checked)" />
          <label class="form-check-label" for="aut-adm">Subdirector administrativo</label>
        </div>
      </div>
    </section>
  </EstadoPedido>
</template>
