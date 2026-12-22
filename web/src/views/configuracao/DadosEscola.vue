<script setup>
import { reactive, watch } from 'vue';
import { escola as recursoEscola } from '@/api/recursos/escola.js';
import { usePedido, useAccao } from '@/composables/usePedido.js';
import EstadoPedido from '@/components/EstadoPedido.vue';
import MensagemAccao from '@/components/MensagemAccao.vue';
import LogotipoEscola from '@/components/LogotipoEscola.vue';
import { useLogotipo } from '@/composables/useLogotipo.js';

// Dados da escola: o decreto de criação e o que os certificados levam (visto, fórmula do técnico médio, data de
// nascimento), o aviso de faltas e os contactos
// que os encarregados vêem no portal (com as instruções de pagamento) e se o aluno vê as propinas.
const { dados, carregando, erro, executar } = usePedido(() => recursoEscola.obter());
const accao = useAccao();
const f = reactive({ decreto: '', limite: 3, telefone: '', emailContacto: '', morada: '', horarioAtendimento: '', instrucoesPagamento: '', propinasAluno: true,
  visto: '', formula: '2pc_pap', nascimento: false });
watch(dados, (e) => Object.assign(f, {
  decreto: e?.decretoCriacao ?? '', limite: e?.limiteAvisoFaltas ?? 3, telefone: e?.telefone ?? '', emailContacto: e?.emailContacto ?? '',
  morada: e?.morada ?? '', horarioAtendimento: e?.horarioAtendimento ?? '', instrucoesPagamento: e?.instrucoesPagamento ?? '',
  propinasAluno: e?.propinasNoPortalAluno ?? true,
  visto: e?.vistoNome ?? '', formula: e?.formulaCfcTecnico ?? '2pc_pap', nascimento: e?.certificadoMostraNascimento ?? false,
}));
// Logótipo: ao trocar, o cabeçalho da app muda logo
const { definir: definirLogotipo } = useLogotipo();
const NATUREZA = { publica: 'Pública', privada: 'Privada', comparticipada: 'Comparticipada' };

async function gravar() {
  const r = await accao.correr(() => recursoEscola.actualizar({
    decretoCriacao: f.decreto || undefined, limiteAvisoFaltas: Number(f.limite),
    telefone: f.telefone.trim(), emailContacto: f.emailContacto.trim(), morada: f.morada.trim(),
    horarioAtendimento: f.horarioAtendimento.trim(), instrucoesPagamento: f.instrucoesPagamento.trim(),
    propinasNoPortalAluno: f.propinasAluno,
    vistoNome: f.visto.trim(), formulaCfcTecnico: f.formula, certificadoMostraNascimento: f.nascimento,
  }), 'Dados da escola gravados.');
  if (r) dados.value = r;
}
</script>

<template>
  <MensagemAccao :erro="accao.erro.value" :sucesso="accao.sucesso.value" />
  <EstadoPedido :carregando="carregando" :erro="erro" @repetir="executar()">
    <form v-if="dados" class="card card-body shadow-sm" @submit.prevent="gravar">
      <dl class="row mb-3">
        <dt class="col-sm-3">Nome</dt><dd class="col-sm-9">{{ dados.nome }}</dd>
        <dt class="col-sm-3">Código</dt><dd class="col-sm-9">{{ dados.codigo }}</dd>
        <dt class="col-sm-3">Local</dt><dd class="col-sm-9">{{ dados.municipio }}, {{ dados.provincia }}</dd>
        <dt class="col-sm-3">Natureza</dt><dd class="col-sm-9">{{ NATUREZA[dados.natureza] }}</dd>
      </dl>
      <p class="small text-body-secondary">O nome, o código e o local são alterados pela administração da plataforma.</p>
      <h2 class="h6">Logótipo da escola</h2>
      <p class="small text-body-secondary">Aparece no cabeçalho da app (também no portal dos encarregados e dos alunos) e nas pautas impressas.</p>
      <LogotipoEscola caminho="/escola/logotipo" :nome-escola="dados.nome" class="mb-4" @mudou="definirLogotipo" />
      <div class="row g-2 mb-4">
        <div class="col-md-8">
          <label class="form-label" for="decreto">Decreto executivo de criação</label>
          <input id="decreto" v-model="f.decreto" class="form-control" placeholder="Ex.: 123/2015, de 10 de Março" minlength="3" aria-describedby="decreto-ajuda" />
          <div id="decreto-ajuda" class="form-text">Aparece nos certificados: "… criado sob o Decreto Executivo n.º …".</div>
        </div>
        <div class="col-md-4">
          <label class="form-label" for="limite">Aviso de faltas</label>
          <input id="limite" v-model="f.limite" type="number" min="1" max="30" class="form-control" aria-describedby="limite-ajuda" />
          <div id="limite-ajuda" class="form-text">Faltas injustificadas numa disciplina, no trimestre, para avisar o encarregado no portal.</div>
        </div>
      </div>

      <h2 class="h6">Certificados</h2>
      <div class="row g-2 mb-4">
        <div class="col-md-6">
          <label class="form-label" for="e-visto">Visto (Director(a) ou Secretário(a) Municipal ou Provincial)</label>
          <input id="e-visto" v-model="f.visto" class="form-control" maxlength="120" aria-describedby="e-visto-ajuda" />
          <div id="e-visto-ajuda" class="form-text">Nome impresso no canto superior esquerdo do certificado. Em branco, fica a linha para escrever à mão.</div>
        </div>
        <div class="col-md-6">
          <label class="form-label" for="e-formula">Classificação final do técnico médio</label>
          <select id="e-formula" v-model="f.formula" class="form-select" aria-describedby="e-formula-ajuda">
            <option value="2pc_pap">(2 × PC + PAP) / 3, do modelo oficial</option>
            <option value="4ma_pap_nec">(4 × MA + PAP + NEC) / 6, com a nota do estágio</option>
          </select>
          <div id="e-formula-ajuda" class="form-text">PC: média do plano curricular. PAP: prova de aptidão profissional. NEC: nota do estágio curricular.</div>
        </div>
        <div class="col-12">
          <div class="form-check form-switch">
            <input id="e-nascimento" v-model="f.nascimento" class="form-check-input" type="checkbox" role="switch" aria-describedby="e-nascimento-ajuda" />
            <label class="form-check-label" for="e-nascimento">Pôr a data de nascimento e a nacionalidade no certificado</label>
          </div>
          <div id="e-nascimento-ajuda" class="form-text">Os modelos oficiais (Decreto Executivo n.º 479/18) não as têm.</div>
        </div>
      </div>

      <h2 class="h6">Portal dos encarregados e dos alunos</h2>
      <p class="small text-body-secondary">Aparecem no separador «Escola» do portal. Deixe em branco o que não quiser mostrar.</p>
      <div class="row g-2">
        <div class="col-md-4"><label class="form-label" for="e-tel">Telefone</label>
          <input id="e-tel" v-model="f.telefone" type="tel" class="form-control" placeholder="+244 222 000 000" /></div>
        <div class="col-md-4"><label class="form-label" for="e-email">Email</label>
          <input id="e-email" v-model="f.emailContacto" type="email" class="form-control" placeholder="secretaria@escola.ao" /></div>
        <div class="col-md-4"><label class="form-label" for="e-atend">Horário de atendimento</label>
          <input id="e-atend" v-model="f.horarioAtendimento" class="form-control" placeholder="Segunda a sexta, 8h00–15h00" /></div>
        <div class="col-12"><label class="form-label" for="e-morada">Morada</label>
          <input id="e-morada" v-model="f.morada" class="form-control" /></div>
        <div class="col-12"><label class="form-label" for="e-pagar">Como pagar as propinas</label>
          <textarea id="e-pagar" v-model="f.instrucoesPagamento" class="form-control" rows="3" maxlength="500"
                    placeholder="Ex.: Na secretaria (dinheiro ou TPA) ou por transferência para o IBAN …, com o n.º de processo no descritivo." /></div>
        <div class="col-12">
          <div class="form-check form-switch mt-2">
            <input id="e-propinas-aluno" v-model="f.propinasAluno" class="form-check-input" type="checkbox" role="switch" aria-describedby="e-propinas-ajuda" />
            <label class="form-check-label" for="e-propinas-aluno">Mostrar as propinas ao aluno</label>
          </div>
          <div id="e-propinas-ajuda" class="form-text">Desligado, as propinas e os recibos aparecem só ao encarregado. As notas e as faltas aparecem sempre.</div>
        </div>
      </div>
      <div class="mt-3"><button type="submit" class="btn btn-primary" :disabled="accao.ocupado.value">Gravar</button></div>
    </form>
  </EstadoPedido>
</template>
