// O texto do aviso de fim da sessão guardada no aparelho (AvisoSessao.vue). Aparece nos últimos 2 dias.

export const AVISAR_ANTES = 2 * 24 * 60 * 60 * 1000;

const DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];

/** «hoje às 14:05», «amanhã às 08:30» ou «quinta-feira às 10:00». */
export function quandoAcaba(fim, agora = Date.now()) {
  const f = new Date(fim);
  const hora = f.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
  const dia = (d) => new Date(d).toDateString();
  if (dia(fim) === dia(agora)) return `hoje às ${hora}`;
  if (dia(fim) === dia(agora + 24 * 60 * 60 * 1000)) return `amanhã às ${hora}`;
  return `${DIAS[f.getDay()]} às ${hora}`;
}

/**
 * @param {number|null} fim quando acaba a sessão (ms)
 * @param {number} agora
 * @param {number} porEnviar registos por enviar (sem os recusados)
 * @returns {{ titulo: string, texto: string, forte: boolean } | null}
 */
export function textoAvisoSessao(fim, agora, porEnviar = 0) {
  if (!fim || fim - agora > AVISAR_ANTES || fim <= agora) return null;
  const quando = quandoAcaba(fim, agora);
  if (porEnviar > 0) {
    const registos = porEnviar === 1 ? '1 registo por enviar' : `${porEnviar} registos por enviar`;
    return {
      forte: true,
      titulo: `A sessão neste telemóvel acaba ${quando}.`,
      texto: `Tem ${registos}: ligue-se à internet antes disso para os enviar. Se a sessão acabar, ficam guardados e seguem depois de entrar de novo com a palavra-passe.`,
    };
  }
  return {
    forte: false,
    titulo: `A sessão neste telemóvel acaba ${quando}.`,
    texto: 'Depois disso, entre de novo com a palavra-passe (é preciso internet).',
  };
}
