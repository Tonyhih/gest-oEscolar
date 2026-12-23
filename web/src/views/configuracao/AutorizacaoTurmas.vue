<script setup>
import { escola as recursoEscola } from '@/api/recursos/escola.js';
import { usePedido, useAccao } from '@/composables/usePedido.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';

// Permissões (só o director): os subdirectores criam turmas só se o director os autorizar (ligado por omissão).
// Antes ficava no topo da página Turmas; é uma escolha feita uma vez, por isso está aqui.
// A secretaria, ao criar uma turma do catálogo, só cria a classe, o curso e o plano que faltam se o director a
// autorizar (desligado por omissão); os subdirectores fazem-no sempre.
const escola = usePedido(() => recursoEscola.obter(), { inicial: null });
const autorizacao = useAccao();
const MENSAGENS = {
  pedagogico: (v) => `Subdirector pedagógico: ${v ? 'pode' : 'já não pode'} criar turmas.`,
  administrativo: (v) => `Subdirector administrativo: ${v ? 'pode' : 'já não pode'} criar turmas.`,
  secretaria: (v) => `Secretaria: ${v ? 'pode' : 'já não pode'} criar a classe e o plano curricular que faltam ao criar uma turma.`,
};
async function autorizar(chave, valor) {
  const r = await autorizacao.correr(() => recursoEscola.gravarAutorizacaoTurmas({ [chave]: valor }), MENSAGENS[chave](valor));
  if (r) {
    escola.dados.value = { ...escola.dados.value, subpedagogicoCriaTurmas: r.pedagogico, subadministrativoCriaTurmas: r.administrativo,
                           secretariaCriaPlanos: r.secretaria };
  } else escola.executar();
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
      <h2 id="t-autorizacao-planos" class="h6 mt-3">Planos curriculares ao criar turmas</h2>
      <p class="small text-body-secondary mb-2">Ao criar uma turma com o curso e a classe do catálogo, o sistema cria a classe, o curso e
        o plano curricular que a escola ainda não tem. Os subdirectores podem sempre; a secretaria só com esta autorização.</p>
      <div class="form-check form-switch mb-0" data-autorizacao-secretaria>
        <input id="aut-sec" class="form-check-input" type="checkbox" role="switch" :checked="escola.dados.value.secretariaCriaPlanos"
               :disabled="autorizacao.ocupado.value" @change="autorizar('secretaria', $event.target.checked)" />
        <label class="form-check-label" for="aut-sec">Secretaria</label>
      </div>
    </section>
  </EstadoPedido>
</template>
