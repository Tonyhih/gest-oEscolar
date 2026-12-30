<script setup>
import { computed } from 'vue';
import { dataHora } from '@/util/formatar.js';
import { usePortal } from '@/stores/portal.js';

// Comunicados livres da direcção no portal: a escola escreve o texto e escolhe quem o recebe. Ao contrário dos
// avisos automáticos, aqui há quem pede confirmação de leitura. Os comunicados vêm do portal (stores/portal.js).
const portal = usePortal();
const lista = computed(() => portal.comunicados?.comunicados ?? []);
const naoLidos = computed(() => lista.value.filter((c) => !c.lido).length);
const marcar = (ids, confirmar = false) => portal.marcarComunicadosLidos(ids, confirmar);
</script>

<template>
  <section class="card shadow-sm" aria-labelledby="t-comunicados">
    <div class="card-header d-flex flex-wrap justify-content-between align-items-center gap-2">
      <h2 id="t-comunicados" class="h6 mb-0">
        Comunicados <span v-if="naoLidos" class="badge rounded-pill text-bg-danger">{{ naoLidos }} por ler</span>
      </h2>
      <button v-if="naoLidos" type="button" class="btn btn-sm btn-outline-secondary" @click="marcar([])">
        Marcar todos como lidos</button>
    </div>
    <ul class="list-group list-group-flush">
      <li v-for="c in lista" :key="c.id" class="list-group-item" :class="{ 'bg-body-tertiary': c.lido }">
        <div class="d-flex flex-wrap justify-content-between gap-2">
          <span>
            <span v-if="c.fixado" class="badge text-bg-primary me-1">Fixado</span>
            <strong :class="{ 'fw-normal': c.lido }">{{ c.titulo }}</strong>
          </span>
          <span class="small text-body-secondary">{{ dataHora(c.publicadoEm ?? c.criadoEm) }}</span>
        </div>
        <div class="small mt-1" style="white-space: pre-line">{{ c.mensagem }}</div>
        <div class="d-flex flex-wrap gap-3 mt-2 align-items-center">
          <button v-if="!c.lido" type="button" class="btn btn-sm btn-link p-0" @click="marcar([c.id])">Marcar como lido</button>
          <template v-if="c.requerConfirmacao">
            <button v-if="!c.confirmado" type="button" class="btn btn-sm btn-primary" @click="marcar([c.id], true)">Confirmo que li</button>
            <span v-else class="small text-success">✓ Confirmado</span>
          </template>
        </div>
      </li>
      <li v-if="!lista.length" class="list-group-item small text-body-secondary">
        {{ portal.carregandoComunicados ? 'A carregar…' : 'Sem comunicados da escola de momento.' }}
      </li>
    </ul>
  </section>
</template>
