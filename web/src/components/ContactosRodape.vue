<script setup>
// Contactos do PJschool, no rodapé de todas as páginas (texto dado pelo utilizador). O número abre o telefone e o e-mail abre o correio.
const TELEFONE = '923 833 743';
const EMAIL = 'pauloezequiel62@yahoo.com.br';
const digitos = TELEFONE.replace(/\D/g, '');
</script>

<template>
  <ul class="contactos list-unstyled mb-0" aria-label="Contactos">
    <li>Contacto: <a :href="`tel:${digitos}`">{{ TELEFONE }}</a></li>
    <li>WhatsApp: {{ TELEFONE }}</li>
    <li>E-mail: <a :href="`mailto:${EMAIL}`">{{ EMAIL }}</a></li>
  </ul>
</template>

<style scoped>
.contactos { display: flex; flex-wrap: wrap; gap: 0.25rem 1rem; }
.contactos a { color: inherit; text-underline-offset: 2px; }
</style>
