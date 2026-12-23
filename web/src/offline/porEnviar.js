// Os registos feitos sem internet que ainda estão neste aparelho, à vista na página a que dizem respeito
// (as faltas na página das faltas, as notas na grelha, o pagamento na ficha do aluno). As listas guardadas são as da
// última vez com rede: sem isto, uma falta marcada sem rede não aparecia ao voltar à página e podia ser marcada
// outra vez.
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { contarFila } from '@/offline/fila.js';

/** O registo diz respeito a um destes caminhos (prefixos) e passa o filtro (opcional)? */
export function dizRespeito(item, prefixos, filtro) {
  const caminho = item?.caminho ?? '';
  const porCaminho = !prefixos?.length || prefixos.some((p) => caminho === p || caminho.startsWith(`${p}/`) || caminho.startsWith(`${p}?`));
  return porCaminho && (!filtro || filtro(item));
}

/** O último registo da fila feito com este método e caminho (e a mesma query, nos campos indicados). */
export function ultimoNaFila(itens, metodo, caminho, query = {}) {
  const iguais = itens.filter((i) => i.metodo === metodo && i.caminho === caminho
    && Object.entries(query).every(([k, v]) => String(i.query?.[k] ?? '') === String(v ?? '')));
  return iguais.sort((a, b) => b.criadoEm - a.criadoEm)[0];
}

/**
 * As faltas de uma aula com o que ficou por enviar por cima: a última gravação da lista (PUT) substitui a do
 * servidor, e as faltas vermelhas por enviar juntam-se às do servidor.
 * @returns {{ faltaram: Set<string>|null, vermelhas: Array<{ matricula: string, ocorrencia: string }> }}
 */
export function faltasPorEnviar(itens, turmaId, disciplinaId, data) {
  const base = `/turmas/${turmaId}/disciplinas/${disciplinaId}`;
  const lista = ultimoNaFila(itens.filter((i) => i.estado !== 'erro'), 'PUT', `${base}/faltas`, { data });
  const vermelhas = itens.filter((i) => i.estado !== 'erro' && i.metodo === 'POST' && i.caminho === `${base}/faltas-disciplinares`
    && i.corpo?.data === data).map((i) => ({ matricula: i.corpo.matricula, ocorrencia: i.corpo.ocorrencia, porEnviar: true }));
  return { faltaram: lista && Array.isArray(lista.corpo) ? new Set(lista.corpo) : null, vermelhas };
}

/**
 * As notas de uma grelha com a última gravação por enviar por cima (por matrícula). Devolve as linhas da grelha
 * com `porEnviar` nas que mudaram, ou as mesmas linhas se não houver nada por enviar.
 */
export function notasPorEnviar(itens, turmaId, disciplinaId, trimestre, linhas) {
  const r = ultimoNaFila(itens.filter((i) => i.estado !== 'erro'), 'PUT', `/turmas/${turmaId}/disciplinas/${disciplinaId}/notas`, { trimestre });
  if (!r || !Array.isArray(r.corpo)) return { linhas, porEnviar: null };
  const porMatricula = new Map(r.corpo.map((n) => [n.matricula, n]));
  return {
    porEnviar: r,
    linhas: linhas.map((l) => {
      const n = porMatricula.get(l.matricula);
      return n ? { ...l, ac: n.ac ?? l.ac, npp: n.npp ?? null, npt: n.npt ?? null, porEnviar: true } : l;
    }),
  };
}

/**
 * Os registos por enviar (e os recusados) deste utilizador que dizem respeito a esta página. Actualiza-se quando a
 * fila muda (um registo novo, um envio, um apagado).
 * @param {() => string[]} prefixos caminhos da API desta página (por exemplo, [`/turmas/${id}`])
 * @param {(item: object) => boolean} [filtro]
 */
export function usePorEnviar(prefixos, filtro) {
  const itens = ref([]);
  const todos = ref([]);
  async function actualizar() {
    todos.value = await contarFila().catch(() => []);
    itens.value = todos.value.filter((i) => dizRespeito(i, prefixos(), filtro));
  }
  const ouvir = () => { actualizar(); };
  onMounted(() => {
    actualizar();
    window.addEventListener('pjschool:fila', ouvir);
    window.addEventListener('pjschool:sincronizado', ouvir);
  });
  onBeforeUnmount(() => {
    window.removeEventListener('pjschool:fila', ouvir);
    window.removeEventListener('pjschool:sincronizado', ouvir);
  });
  return { itens, todos, actualizar };
}
