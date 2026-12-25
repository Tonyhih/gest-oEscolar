<script setup>
// O emoji triste de quem não transitou, desenhado aqui para ser igual em todos os telemóveis. Só desenho (sem texto).
</script>

<template>
  <svg viewBox="0 0 140 140" class="arte" aria-hidden="true" focusable="false">
    <defs>
      <radialGradient id="triste-cara" cx="0.38" cy="0.28" r="0.8">
        <stop offset="0" stop-color="#fff0a6" /><stop offset="0.5" stop-color="#ffd23f" /><stop offset="1" stop-color="#eb9a12" />
      </radialGradient>
      <linearGradient id="triste-lagrima" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#c9ecff" /><stop offset="1" stop-color="#3da5ee" />
      </linearGradient>
    </defs>
    <ellipse cx="70" cy="131" rx="40" ry="5" fill="#0d2a52" fill-opacity="0.14" />
    <g class="cara">
      <circle cx="70" cy="66" r="56" fill="url(#triste-cara)" />
      <ellipse cx="50" cy="29" rx="20" ry="9" fill="#fff" fill-opacity="0.45" transform="rotate(-28 50 29)" />
      <!-- Sobrancelhas levantadas ao meio -->
      <path d="M32 50Q42 40 56 40" fill="none" stroke="#8a5207" stroke-width="5" stroke-linecap="round" />
      <path d="M108 50Q98 40 84 40" fill="none" stroke="#8a5207" stroke-width="5" stroke-linecap="round" />
      <!-- Olhos grandes e brilhantes -->
      <ellipse cx="49" cy="66" rx="10" ry="12.5" fill="#4a2c06" /><ellipse cx="91" cy="66" rx="10" ry="12.5" fill="#4a2c06" />
      <circle cx="45.5" cy="60.5" r="4.2" fill="#fff" /><circle cx="87.5" cy="60.5" r="4.2" fill="#fff" />
      <circle cx="53" cy="72" r="2.2" fill="#fff" fill-opacity="0.85" /><circle cx="95" cy="72" r="2.2" fill="#fff" fill-opacity="0.85" />
      <ellipse cx="33" cy="84" rx="9" ry="5.5" fill="#ff8a50" fill-opacity="0.4" /><ellipse cx="107" cy="84" rx="9" ry="5.5" fill="#ff8a50" fill-opacity="0.4" />
      <path d="M52 101Q70 84 88 101" fill="none" stroke="#6b3f07" stroke-width="5.5" stroke-linecap="round" />
    </g>
    <path class="lagrima" d="M97 82C102 90 105 94 105 99A8 8 0 0 1 89 99C89 94 92 90 97 82Z" fill="url(#triste-lagrima)" />
  </svg>
</template>

<style scoped>
.arte { display: block; width: 100%; height: auto; overflow: visible; }
.cara { transform-origin: 70px 122px; animation: abanar 3.2s ease-in-out infinite; }
.lagrima { animation: cair 3.2s ease-in infinite; }
@keyframes abanar { 0%, 100% { transform: rotate(-2.5deg); } 50% { transform: rotate(2.5deg); } }
@keyframes cair {
  0%, 25% { opacity: 0; transform: translateY(-6px); }
  40% { opacity: 1; transform: translateY(0); }
  80% { opacity: 1; transform: translateY(14px); }
  100% { opacity: 0; transform: translateY(30px); }
}
@media (prefers-reduced-motion: reduce) { .cara, .lagrima { animation: none; } }
</style>
