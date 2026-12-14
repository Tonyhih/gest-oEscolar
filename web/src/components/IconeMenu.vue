<script setup>
import { computed } from 'vue';

// Ícones de traço (24×24) do menu lateral, um por rota. Decorativos: o texto da ligação dá o nome.
const CAMINHOS = {
  escola: ['M22 10 12 5 2 10l10 5 10-5Z', 'M6 12v5c3 2 9 2 12 0v-5'],
  inicio: ['M3 11 12 4l9 7', 'M5 10v10h14V10', 'M10 20v-5h4v5'],
  painel: ['M3 3h7v9H3z', 'M14 3h7v5h-7z', 'M14 12h7v9h-7z', 'M3 16h7v5H3z'],
  turmas: ['M3 21V8l9-5 9 5v13', 'M9 21v-6h6v6'],
  'direccao-turma': ['M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6Z', 'm9 12 2 2 4-4'],
  'meu-horario': ['M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18Z', 'M12 7v5l3 2'],
  matriculas: ['M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z', 'M14 3v6h6', 'M12 12v6', 'M9 15h6'],
  pagamentos: ['M2 6h20v12H2z', 'M2 10h20', 'M6 15h4'],
  alunos: ['M9 4a4 4 0 1 0 0 8 4 4 0 1 0 0-8Z', 'M2 21c0-4 3-6 7-6s7 2 7 6', 'M16 4a4 4 0 0 1 0 8', 'M22 21c0-3-2-5-4-5.5'],
  estagios: ['M3 7h18v13H3z', 'M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2', 'M3 13h18'],
  configuracao: ['M4 6h10', 'M18 6h2', 'M16 4v4', 'M4 12h4', 'M12 12h8', 'M10 10v4', 'M4 18h11', 'M19 18h1', 'M17 16v4'],
  utilizadores: ['M12 3a4 4 0 1 0 0 8 4 4 0 1 0 0-8Z', 'M4 21c0-4 3.5-7 8-7s8 3 8 7'],
  auditoria: ['M3 12a9 9 0 1 0 3-6.7', 'M3 4v5h5', 'M12 8v4l3 2'],
  escolas: ['M22 10 12 5 2 10l10 5 10-5Z', 'M6 12v5c3 2 9 2 12 0v-5'],
  portal: ['M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z', 'M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5'],
  menu: ['M4 6h16', 'M4 12h16', 'M4 18h16'],
  sair: ['M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4', 'M10 17l5-5-5-5', 'M15 12H3'],
  chave: ['M15 3a6 6 0 1 0 0 12 6 6 0 1 0 0-12Z', 'M10.5 13.5 3 21', 'M6 18l2 2', 'M8 16l2 2'],
};

const props = defineProps({ nome: { type: String, required: true }, tamanho: { type: Number, default: 18 } });
const caminhos = computed(() => CAMINHOS[props.nome] ?? ['M12 11a1 1 0 1 0 0 2 1 1 0 1 0 0-2Z']);
</script>

<template>
  <svg :width="tamanho" :height="tamanho" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
       stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
    <path v-for="d in caminhos" :key="d" :d="d" />
  </svg>
</template>
