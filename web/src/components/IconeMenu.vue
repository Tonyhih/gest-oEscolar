<script setup>
import { computed } from 'vue';

// Ícones de traço (24×24) do menu lateral (um por rota) e dos atalhos. Decorativos: o texto da ligação dá o nome.
const CAMINHOS = {
  escola: ['M22 10 12 5 2 10l10 5 10-5Z', 'M6 12v5c3 2 9 2 12 0v-5'],
  inicio: ['M3 11 12 4l9 7', 'M5 10v10h14V10', 'M10 20v-5h4v5'],
  painel: ['M3 3h7v9H3z', 'M14 3h7v5h-7z', 'M14 12h7v9h-7z', 'M3 16h7v5H3z'],
  turmas: ['M3 21V8l9-5 9 5v13', 'M9 21v-6h6v6'],
  'direccao-turma': ['M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6Z', 'm9 12 2 2 4-4'],
  distribuicao: ['M3 4h18v16H3z', 'M3 10h18', 'M9 10v10', 'M14 14a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0', 'M12.5 19c.4-1.5 1.5-2.2 3-2.2s2.6.7 3 2.2'],
  horario: ['M3 5h18v16H3z', 'M3 10h18', 'M8 3v4', 'M16 3v4', 'M12 13v3l2 1'],
  'meu-horario': ['M3 5h18v16H3z', 'M3 10h18', 'M8 3v4', 'M16 3v4', 'M12 13v3l2 1'],
  'portal-horario': ['M3 5h18v16H3z', 'M3 10h18', 'M8 3v4', 'M16 3v4', 'M12 13v3l2 1'],
  'carga-horaria': ['M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18Z', 'M12 7v5l3 2'],
  matriculas: ['M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z', 'M14 3v6h6', 'M12 12v6', 'M9 15h6'],
  pagamentos: ['M2 6h20v12H2z', 'M2 10h20', 'M6 15h4'],
  alunos: ['M9 4a4 4 0 1 0 0 8 4 4 0 1 0 0-8Z', 'M2 21c0-4 3-6 7-6s7 2 7 6', 'M16 4a4 4 0 0 1 0 8', 'M22 21c0-3-2-5-4-5.5'],
  estagios: ['M3 7h18v13H3z', 'M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2', 'M3 13h18'],
  configuracao: ['M4 6h10', 'M18 6h2', 'M16 4v4', 'M4 12h4', 'M12 12h8', 'M10 10v4', 'M4 18h11', 'M19 18h1', 'M17 16v4'],
  utilizadores: ['M12 3a4 4 0 1 0 0 8 4 4 0 1 0 0-8Z', 'M4 21c0-4 3.5-7 8-7s8 3 8 7'],
  mestre: ['M3 18h18', 'M4 18 3 7l5 4 4-7 4 7 5-4-1 11', 'M12 14v.01'],
  auditoria: ['M3 12a9 9 0 1 0 3-6.7', 'M3 4v5h5', 'M12 8v4l3 2'],
  'auditoria-notas': ['M3 12a9 9 0 1 0 3-6.7', 'M3 4v5h5', 'M12 8v4l3 2'],
  escolas: ['M22 10 12 5 2 10l10 5 10-5Z', 'M6 12v5c3 2 9 2 12 0v-5'],
  cobranca: ['M6 3h12v18l-3-2-3 2-3-2-3 2Z', 'M9 8h6', 'M9 12h6', 'M9 16h3'],
  'acesso-restrito': ['M5 11h14v10H5z', 'M8 11V7a4 4 0 0 1 8 0v4', 'M12 15v2'],
  portal: ['M3 3h7v9H3z', 'M14 3h7v5h-7z', 'M14 12h7v9h-7z', 'M3 16h7v5H3z'],
  // Páginas do portal do encarregado e do aluno
  'portal-notas': ['M4 20h4L19 9l-4-4L4 16z', 'M13.5 6.5l4 4'],
  'portal-faltas': ['M3 5h18v16H3z', 'M3 10h18', 'M8 3v4', 'M16 3v4', 'm9.5 13.5 5 5', 'm14.5 13.5-5 5'],
  'portal-propinas': ['M2 6h20v12H2z', 'M2 10h20', 'M6 15h4'],
  'portal-provas': ['M9 4h6v3H9z', 'M8 5.5H6a1 1 0 0 0-1 1V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6.5a1 1 0 0 0-1-1h-2', 'm9 14 2 2 4-4'],
  'portal-quadro-honra': ['M12 3a6 6 0 1 0 0 12 6 6 0 1 0 0-12Z', 'M8.5 13.9 7 22l5-3 5 3-1.5-8.1'],
  'portal-avisos': ['M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9', 'M10.3 21a1.94 1.94 0 0 0 3.4 0'],
  'portal-escola': ['M22 10 12 5 2 10l10 5 10-5Z', 'M6 12v5c3 2 9 2 12 0v-5'],
  acompanhamento: ['M3 3v18h18', 'm7 15 4-4 3 3 5-6'],
  'pedidos-documentos': ['M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z', 'M14 3v6h6', 'm9 15 2 2 4-4'],
  'mapa-geral': ['M3 4h18v16H3z', 'M3 9h18', 'M3 14h18', 'M9 4v16', 'M15 4v16'],
  perfil: ['M3 5h18v14H3z', 'M9 8a2 2 0 1 0 0 4 2 2 0 1 0 0-4Z', 'M5.5 16c.6-1.8 1.9-2.6 3.5-2.6s2.9.8 3.5 2.6', 'M15 10h3', 'M15 14h3'],
  notas: ['M4 20h4L19 9l-4-4L4 16z', 'M13.5 6.5l4 4'],
  'lancar-notas': ['M4 20h4L19 9l-4-4L4 16z', 'M13.5 6.5l4 4'],
  filtro: ['M3 5h18l-7 8v6l-4-2v-4Z'],
  pesquisa: ['M11 4a7 7 0 1 0 0 14 7 7 0 1 0 0-14Z', 'm20 20-4-4'],
  presencas: ['M9 5h11', 'M9 12h11', 'M9 19h11', 'm3 5 1.5 1.5L7 4', 'm3 12 1.5 1.5L7 11', 'm3 19 1.5 1.5L7 18'],
  conselho: ['M8 4a3 3 0 1 0 0 6 3 3 0 1 0 0-6Z', 'M16 4a3 3 0 1 0 0 6 3 3 0 1 0 0-6Z', 'M2 20c0-3.5 2.5-6 6-6 1.5 0 2.9.5 4 1.4', 'M22 20c0-3.5-2.5-6-6-6-1.5 0-2.9.5-4 1.4'],
  conselhos: ['M8 4a3 3 0 1 0 0 6 3 3 0 1 0 0-6Z', 'M16 4a3 3 0 1 0 0 6 3 3 0 1 0 0-6Z', 'M2 20c0-3.5 2.5-6 6-6 1.5 0 2.9.5 4 1.4', 'M22 20c0-3.5-2.5-6-6-6-1.5 0-2.9.5-4 1.4'],
  imprimir: ['M6 9V3h12v6', 'M6 18H4a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-2', 'M6 14h12v7H6z'],
  seta: ['M5 12h14', 'm13 6 6 6-6 6'],
  local: ['M12 21s7-6.5 7-11.5a7 7 0 0 0-14 0C5 14.5 12 21 12 21Z', 'M12 7a2.5 2.5 0 1 0 0 5 2.5 2.5 0 1 0 0-5Z'],
  menu: ['M4 6h16', 'M4 12h16', 'M4 18h16'],
  sair: ['M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4', 'M10 17l5-5-5-5', 'M15 12H3'],
  // Impressão digital: arcos concêntricos
  'impressao-digital': ['M12 11v3a8 8 0 0 1-1.2 4.2', 'M8.5 8.8A4 4 0 0 1 16 11v1.5', 'M16 16.5a14 14 0 0 1-.9 3.5', 'M5.5 7.5A8 8 0 0 1 20 11v2', 'M4 12.5v-1a8 8 0 0 1 .5-2.7', 'M8 12v1a10 10 0 0 1-1 4.5'],
  cadeado: ['M6 11h12a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1Z', 'M8 11V7a4 4 0 0 1 8 0v4', 'M12 15v2'],
  chave: ['M15 3a6 6 0 1 0 0 12 6 6 0 1 0 0-12Z', 'M10.5 13.5 3 21', 'M6 18l2 2', 'M8 16l2 2'],
  'acessos-portal': ['M15 3a6 6 0 1 0 0 12 6 6 0 1 0 0-12Z', 'M10.5 13.5 3 21', 'M6 18l2 2', 'M8 16l2 2'],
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
