import { onBeforeUnmount, ref } from 'vue';

/** true enquanto o ecrã tiver até 575 px de largura (telemóvel na vertical). */
export function useTelemovel(consulta = '(max-width: 575.98px)') {
  const mq = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(consulta) : null;
  const telemovel = ref(Boolean(mq?.matches));
  const mudar = (e) => { telemovel.value = e.matches; };
  mq?.addEventListener?.('change', mudar);
  onBeforeUnmount(() => mq?.removeEventListener?.('change', mudar));
  return telemovel;
}
