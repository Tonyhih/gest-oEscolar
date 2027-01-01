import { computed, onBeforeUnmount, ref, shallowRef } from 'vue';
import { TURMAS_GRANDE, criarGerador } from '@/dominio/horario/gerador.js';
import {
  LUGARES, LUGARES_TODOS, PROPOSTAS, aulasMudadas, avaliar, diagnosticar, feitoComRegrasAntigas, grelhaDosHorarios, horariosDaGrelha, montarProblema, pessoa, postaAMao,
} from '@/dominio/horario/problema.js';
import { causasDasTrancadas } from '@/dominio/horario/trancadas.js';
import { choques, experimentar, nomeDoLugar, porAcertar, porNoOposto, tirarDoOposto } from '@/dominio/horario/mover.js';
import { frasesDosCheios } from '@/dominio/horario/espacos.js';

/** Os dias em que cada pessoa não pode: os de todas as fichas com o mesmo nome, no id da primeira (como em montarProblema). */
function diasDasPessoas(professores) {
  const ids = new Map();
  const dias = {};
  for (const { id, nome, indisponivel } of professores) {
    const chave = pessoa(nome);
    if (!ids.has(chave)) ids.set(chave, id);
    if (indisponivel.length) dias[ids.get(chave)] = [...new Set([...(dias[ids.get(chave)] ?? []), ...indisponivel])].sort();
  }
  return dias;
}

/**
 * O estado da página «Horário» (RF119): o horário actual (o gravado ou uma proposta), as aulas fixas, os dias dos
 * professores e o sábado. O gerador corre fora da página; aqui só se guarda o que ele devolve.
 */
export function useHorario({ gerador = criarGerador() } = {}) {
  const dados = shallowRef(null);
  const aulasAoSabado = ref(false);
  const indisponivel = ref({});          // { professorId: [dias de 1 a 6] }
  const grelha = shallowRef(null);
  const propostas = shallowRef([]);      // [{ ...PROPOSTAS[i], grelha, avaliacao }]
  const escolhida = ref(0);
  const fixas = ref([]);
  const trancadas = ref([]);             // os ids das turmas em que não se mexe (RF130)
  const aGerar = ref(false);
  const avanco = ref(null);              // numa escola grande, { feito: 0 a 1, tentativa, faltam: segundos ou null }
  const aAcabar = ref(false);            // pediram para parar e ficar com o que já está feito
  const parado = ref(false);             // o horário à vista é de um cálculo parado a meio
  const porGravar = ref(false);
  const publicado = ref(null);           // null, ou { em, actual }: a última publicação e se é igual ao que está gravado
  const mexido = ref(false);             // a pessoa mudou alguma coisa (o horário que aparece feito ao abrir não conta)
  const aviso = ref('');
  const causas = ref([]);
  const mudancas = shallowRef([]);       // para «Anular»: como estava antes de cada aula mudada à mão
  const regrasNovas = ref(false);        // as regras das disciplinas mudaram depois de fazer o horário à vista (RF131)
  const antiga = shallowRef(null);       // o horário gravado, quando foi feito com as regras antigas e a página mostra outro no lugar dele
  let querAntiga = '';                   // o ano em que a pessoa pediu para ver o gravado
  let ronda = 0;

  const montado = computed(() => (dados.value ? montarProblema(dados.value, { aulasAoSabado: aulasAoSabado.value, indisponivel: indisponivel.value }) : null));
  const problema = computed(() => montado.value && { ...montado.value, trancadas: montado.value.turmas.map((t) => trancadas.value.includes(t.id)) });
  const nTrancadas = computed(() => problema.value?.trancadas.filter(Boolean).length ?? 0);
  /** O que o horário gravado tinha de errado, para dizer porque é que a página mostra outro. */
  const defeito = computed(() => (antiga.value && avaliar(problema.value, antiga.value).maisDeDois ? 'mais de 2 tempos da mesma disciplina no mesmo dia' : 'os tempos separados'));
  const avaliacao = computed(() => (grelha.value ? avaliar(problema.value, grelha.value) : null));
  const nFixas = computed(() => fixas.value.reduce((n, l) => n + l.filter(Boolean).length, 0));
  /** O que falta acertar depois de mudar aulas à mão, para se poder gravar. */
  const acertar = computed(() => (grelha.value && mudancas.value.length ? problema.value.turmas.flatMap((_, t) => porAcertar(problema.value, grelha.value, t)) : []));
  /** Os professores em duas turmas à mesma hora: só num horário gravado antes, porque o gerador e as mudanças não o deixam. */
  const emChoque = computed(() => (avaliacao.value?.choques ? choques(problema.value, grelha.value) : []));
  /** Os espaços da escola com turmas a mais (RF132): só num horário feito antes de os registar. */
  const espacosCheios = computed(() => (avaliacao.value?.espacosCheios ? frasesDosCheios(problema.value, grelha.value) : []));
  const semFixas = () => problema.value.turmas.map(() => Array(LUGARES_TODOS).fill(0));
  /** O que não pode sair do lugar ao gerar: as turmas trancadas, as aulas fixas e as que a direcção pôs no período oposto, mesmo já gravadas. */
  const presas = () => problema.value.turmas.map((t, i) => Array.from({ length: LUGARES_TODOS },
    (_, l) => (problema.value.trancadas[i] || fixas.value[i][l] || postaAMao(t, grelha.value[i][l] ?? -1, l) ? 1 : 0)));

  /**
   * Dados novos da API: mostra o horário gravado; se ainda não há nenhum, gera logo. Um horário gravado com as regras
   * antigas também se refaz logo, sem gravar: quem abria a página julgava que o gerador é que o tinha feito assim (RF119).
   */
  function carregar(novos) {
    parar();
    dados.value = novos;
    aulasAoSabado.value = novos.aulasAoSabado;
    publicado.value = novos.publicado ?? null;
    indisponivel.value = diasDasPessoas(novos.professores);
    propostas.value = [];
    causas.value = [];
    aviso.value = '';
    porGravar.value = false;
    mexido.value = false;
    mudancas.value = [];
    fixas.value = semFixas();
    regrasNovas.value = false;
    antiga.value = null;
    const gravadas = new Set(novos.horarios.map((h) => h.turma));
    trancadas.value = novos.turmas.filter((t) => t.trancada && gravadas.has(t.id)).map((t) => t.id);
    grelha.value = novos.horarios.length ? grelhaDosHorarios(problema.value, novos.horarios) : null;
    if (!problema.value.turmas.length) return undefined;
    if (!grelha.value) return gerar();
    return querAntiga !== novos.anoLectivo.id && !nTrancadas.value && feitoComRegrasAntigas(problema.value, grelha.value) ? renovar() : undefined;
  }

  async function renovar() {
    const gravada = grelha.value;
    antiga.value = gravada;
    grelha.value = null;
    await gerar();
    // Sem um horário novo, fica o gravado, com a causa à vista
    if (antiga.value === gravada && !grelha.value) { antiga.value = null; grelha.value = gravada; porGravar.value = false; }
  }

  /** Volta ao horário gravado, sem mudar nada na base de dados. */
  function verGravado() {
    parar();
    querAntiga = dados.value.anoLectivo.id;
    grelha.value = antiga.value;
    antiga.value = null;
    trancadas.value = [];
    propostas.value = [];
    mudancas.value = [];
    fixas.value = semFixas();
    causas.value = [];
    aviso.value = '';
    porGravar.value = false;
    mexido.value = false;
  }

  function parar() { ronda += 1; gerador.parar(); aGerar.value = false; avanco.value = null; aAcabar.value = false; }

  /** Pára o cálculo e fica com o melhor horário que dá para arrumar em poucos segundos, a partir do que já está feito. */
  function acabar() { aAcabar.value = true; gerador.acabar(); }

  /** Quem ouve o avanço de n propostas ao mesmo tempo: conta a mais atrasada. Numa escola pequena não se mostra nada. */
  function ouvintes(n) {
    if (problema.value.turmas.length - nTrancadas.value <= TURMAS_GRANDE) return Array(n).fill(undefined);
    const minha = ronda;
    const partes = Array.from({ length: n }, () => ({ feito: 0, tentativa: 1 }));
    let inicio = Date.now(), tentativa = 1;
    avanco.value = { feito: 0, tentativa, faltam: null };
    return partes.map((_, i) => (x) => {
      if (minha !== ronda || aAcabar.value) return;
      partes[i] = x;
      const ultima = partes.reduce((a, b) => (b.tentativa > a.tentativa || (b.tentativa === a.tentativa && b.feito < a.feito) ? b : a));
      if (ultima.tentativa > tentativa) { tentativa = ultima.tentativa; inicio = Date.now(); }
      const passou = (Date.now() - inicio) / 1000;
      avanco.value = { ...ultima, faltam: ultima.feito > 0.03 ? (passou * (1 - ultima.feito)) / ultima.feito : null };
    });
  }

  /** Prepara uma ronda; devolve o número dela, ou null se já se sabe que não cabe. */
  function comecar() {
    parar();
    parado.value = false;
    aviso.value = '';
    causas.value = causasDasTrancadas(problema.value, grelha.value, problema.value.trancadas);
    if (!causas.value.length) causas.value = diagnosticar(problema.value, grelha.value);
    if (causas.value.length) { porGravar.value = true; return null; }
    aGerar.value = true;
    return ronda;
  }

  async function correr(fn) {
    const minha = comecar();
    if (minha === null) return;
    try {
      const r = await fn();
      if (minha !== ronda) return;
      if (r) { porGravar.value = true; regrasNovas.value = false; aviso.value = r; parado.value = aAcabar.value; } else {
        causas.value = ['Não foi encontrado um horário que cumpra todas as regras. Tente gerar outra vez, solte aulas fixas, destranque turmas, dê mais dias a um professor ou mude as regras das disciplinas ou os espaços da escola.'];
      }
    } catch (e) {
      if (e?.name !== 'AbortError' && minha === ronda) causas.value = [e.message];
    } finally {
      if (minha === ronda) { aGerar.value = false; avanco.value = null; aAcabar.value = false; }
    }
  }

  /** Três propostas de raiz (só as turmas trancadas e as aulas fixas ficam). */
  const gerar = () => correr(async () => {
    const p = problema.value;
    const base = grelha.value;
    const naoSaem = base ? presas() : semFixas();
    const ouvir = ouvintes(PROPOSTAS.length);
    const grelhas = await Promise.all(PROPOSTAS.map(({ pesos }, i) => gerador.gerar(p, { pesos, fixas: naoSaem, base }, ouvir[i])));
    const boas = PROPOSTAS.map((x, i) => ({ ...x, grelha: grelhas[i] })).filter((x) => x.grelha).map((x) => ({ ...x, avaliacao: avaliar(p, x.grelha) }));
    if (!boas.length) return '';
    propostas.value = boas;
    escolhida.value = 0;
    mudancas.value = [];
    grelha.value = boas[0].grelha;
    return `Horário pronto. Foi escolhida a proposta «${boas[0].nome}».`;
  });

  /** Refaz o horário actual a mexer em poucas aulas (um professor deixou de poder num dia). */
  const ajustar = () => correr(async () => {
    const p = problema.value;
    const antes = grelha.value;
    const nova = await gerador.gerar(p, { pesos: (propostas.value[escolhida.value] ?? PROPOSTAS[0]).pesos, fixas: presas(), base: antes, ajustar: true }, ...ouvintes(1));
    if (!nova) return '';
    propostas.value = [];
    mudancas.value = [];
    grelha.value = nova;
    const n = aulasMudadas(antes, nova);
    return n ? `Horário refeito: ${n === 1 ? 'mudou 1 aula' : `mudaram ${n} aulas`} de lugar.` : 'O horário já servia: não mudou nenhuma aula.';
  });

  function gerarDeNovo() { mexido.value = true; return gerar(); }

  /** @param {{ em, actual } | null} [publicacao]  o que a API diz da publicação (uma API de antes não o diz) */
  function gravado(publicacao) {
    if (publicacao !== undefined) publicado.value = publicacao;
    else if (publicado.value) publicado.value = { ...publicado.value, actual: false };
    porGravar.value = false;
    mexido.value = false;
    regrasNovas.value = false;
    antiga.value = null;
    aviso.value = '';
  }

  function mudarDia(professorId, dia, pode) {
    mexido.value = true;
    const dias = new Set(indisponivel.value[professorId] ?? []);
    if (pode) dias.delete(dia); else dias.add(dia);
    const novo = { ...indisponivel.value, [professorId]: [...dias].sort() };
    if (!dias.size) delete novo[professorId];
    indisponivel.value = novo;
    // Sem um horário completo por onde partir (a distribuição mudou), gera-se de raiz
    return grelha.value && !avaliacao.value.porCumprir ? ajustar() : gerar();
  }

  function mudarSabado(sim) {
    mexido.value = true;
    aulasAoSabado.value = sim;
    fixas.value = semFixas();
    return gerar();
  }

  function escolher(i) {
    mexido.value = true;
    const nova = propostas.value[i].grelha;
    // Só continuam fixas as aulas que estão no mesmo lugar nesta proposta
    fixas.value = fixas.value.map((l, t) => l.map((f, lugar) => (f && nova[t][lugar] === grelha.value[t][lugar] ? 1 : 0)));
    escolhida.value = i;
    mudancas.value = [];
    grelha.value = nova;
    porGravar.value = true;
  }

  /** Esta proposta muda uma turma trancada? Então não se pode escolher. */
  const mudaTrancada = (i) => problema.value.trancadas.some((t, x) => t && propostas.value[i].grelha[x].some((k, l) => k !== grelha.value[x][l]));

  /** Tranca ou destranca uma turma (RF130). Fica na base de dados com «Gravar horário». */
  function trancar(turma) {
    const p = problema.value;
    const { id, designacao } = p.turmas[turma];
    const estava = trancadas.value.includes(id);
    if (!estava && !avaliar({ ...p, turmas: [p.turmas[turma]] }, [grelha.value[turma]]).valido) {
      aviso.value = `Não dá: o horário da ${designacao} ainda tem coisas por acertar. Só se tranca uma turma que esteja boa.`;
      return;
    }
    trancadas.value = estava ? trancadas.value.filter((x) => x !== id) : [...trancadas.value, id];
    porGravar.value = true;
    mexido.value = true;
    causas.value = [];
    aviso.value = estava ? `${designacao} destrancada.` : `${designacao} trancada: «Gerar de novo» só mexe nas outras.`;
  }
  function destrancarTodas() {
    trancadas.value = [];
    porGravar.value = true;
    mexido.value = true;
    causas.value = [];
    aviso.value = 'Turmas destrancadas.';
  }

  function fixar(turma, lugar) { fixas.value[turma][lugar] = fixas.value[turma][lugar] ? 0 : 1; }
  function soltar() { fixas.value = semFixas(); }

  /**
   * Muda uma aula de lugar à mão (RF124). A aula mudada fica fixa, para não sair dali ao gerar de novo.
   * @param {{ turma: number, de: number, para: number, professor?: number }} mudanca
   * @returns {boolean} falso se não se pode (o aviso diz porquê)
   */
  function mover(mudanca) {
    const { turma, de, para } = mudanca;
    const { grelha: nova, trocas, motivo } = experimentar(problema.value, grelha.value, mudanca);
    if (motivo) { aviso.value = `Não dá: ${motivo}`; return false; }
    const t = problema.value.turmas[turma];
    if (trocas.some(({ a, b }) => (a >= LUGARES) !== (b >= LUGARES))) propostas.value = []; // como em guardar()
    const [aula, outra] = [de, para].map((l) => t.disciplinas[grelha.value[turma][l]]?.nome);
    mudancas.value = [...mudancas.value, { grelha: grelha.value, fixas: fixas.value.map((l) => [...l]), escolhida: escolhida.value }];
    const novasFixas = fixas.value.map((l) => [...l]);
    for (const { turma: i, a, b } of trocas) [novasFixas[i][a], novasFixas[i][b]] = [novasFixas[i][b], novasFixas[i][a]];
    novasFixas[turma][para] = 1;
    fixas.value = novasFixas;
    grelha.value = nova;
    escolhida.value = -1; // já não é nenhuma das propostas, que continuam à mão
    causas.value = [];
    porGravar.value = true;
    mexido.value = true;
    aviso.value = `${aula} da ${t.designacao} passou para ${nomeDoLugar(para)}${outra ? `, e ${outra} para ${nomeDoLugar(de)}` : ''}.${
      trocas.at(-1).turma !== turma ? ` A ${problema.value.turmas[trocas.at(-1).turma].designacao} trocou também.` : ''}`;
    return true;
  }

  /** Guarda uma mudança feita à mão no período oposto (RF127), para «Anular» e para gravar. */
  function guardar({ grelha: nova, mexidos }, turma, lugarFixo, texto) {
    mudancas.value = [...mudancas.value, { grelha: grelha.value, fixas: fixas.value.map((l) => [...l]), escolhida: escolhida.value }];
    fixas.value = fixas.value.map((l, t) => (t === turma ? l.map((f, i) => (mexidos.includes(i) ? 0 : f)) : l));
    if (lugarFixo >= 0) fixas.value[turma][lugarFixo] = 1;
    grelha.value = nova;
    propostas.value = []; // não têm esta aula: escolher uma delas perdia-a
    escolhida.value = -1;
    causas.value = [];
    porGravar.value = true;
    mexido.value = true;
    aviso.value = texto;
    return true;
  }

  /** Põe uma aula num lugar do período oposto. @param {{ turma: number, disciplina: number, lugar: number }} pedido */
  function porOposto(pedido) {
    const r = porNoOposto(problema.value, grelha.value, pedido, fixas.value[pedido.turma]);
    if (r.motivo) { aviso.value = `Não dá: ${r.motivo}`; return false; }
    const t = problema.value.turmas[pedido.turma];
    return guardar(r, pedido.turma, pedido.lugar, `${t.disciplinas[pedido.disciplina].nome} da ${t.designacao} passou para ${nomeDoLugar(pedido.lugar)}.`);
  }

  /** Tira uma aula do período oposto: volta para o turno da turma. @param {{ turma: number, lugar: number }} pedido */
  function tirarOposto(pedido) {
    const r = tirarDoOposto(problema.value, grelha.value, pedido, fixas.value[pedido.turma]);
    if (r.motivo) { aviso.value = `Não dá: ${r.motivo}`; return false; }
    const t = problema.value.turmas[pedido.turma];
    return guardar(r, pedido.turma, -1, `${t.disciplinas[grelha.value[pedido.turma][pedido.lugar]].nome} da ${t.designacao} voltou para ${nomeDoLugar(r.mexidos[1])}.`);
  }

  /** Desfaz a última aula mudada à mão. */
  function anular() {
    const antes = mudancas.value.at(-1);
    if (!antes) return;
    const presa = problema.value.turmas.findIndex((_, i) => problema.value.trancadas[i] && antes.grelha[i].some((k, l) => k !== grelha.value[i][l]));
    if (presa >= 0) { aviso.value = `Não dá: ${problema.value.turmas[presa].designacao} está trancada. Destranque-a para anular.`; return; }
    mudancas.value = mudancas.value.slice(0, -1);
    grelha.value = antes.grelha;
    fixas.value = antes.fixas;
    escolhida.value = antes.escolhida;
    porGravar.value = true;
    aviso.value = 'Mudança anulada.';
  }

  /** A turma mudou de sala (já gravado na API): as aulas ficam onde estão. */
  function mudarSala(turmaId, sala) {
    dados.value = { ...dados.value, turmas: dados.value.turmas.map((t) => (t.id === turmaId ? { ...t, sala } : t)) };
  }

  /** As horas dos tempos que a API gravou. */
  function mudarHoras(novas) { dados.value = { ...dados.value, ...novas }; }

  /**
   * As regras das disciplinas que a API gravou (RF131). O horário à vista fica como está, até a pessoa gerar de novo; sem
   * nenhum, faz-se logo. As outras propostas saem: foram feitas com as regras de antes.
   * @param {{ id: string, fimDoDia: string }[]} novas
   */
  function mudarRegras(novas) {
    const fim = new Map(novas.map((d) => [d.id, d.fimDoDia]));
    dados.value = { ...dados.value, turmas: dados.value.turmas.map((t) => ({ ...t, disciplinas: t.disciplinas.map((d) => (fim.has(d.id) ? { ...d, fimDoDia: fim.get(d.id) } : d)) })) };
    causas.value = [];
    if (!grelha.value) return problema.value.turmas.length ? gerar() : undefined;
    propostas.value = [];
    escolhida.value = -1;
    regrasNovas.value = true;
    return undefined;
  }

  /**
   * Os espaços da escola que a API gravou (RF132). O horário à vista fica como está: se não os respeitar, a página diz onde e
   * pede para gerar de novo. As outras propostas saem, porque foram feitas sem contar com eles. Os professores e os alunos só
   * vêem os espaços novos depois de se publicar outra vez.
   * @param {object[]} novos  como em GET /horario
   */
  function mudarEspacos(novos) {
    const onde = (espacos = []) => JSON.stringify(espacos.map((e) => [e.nome, e.disciplinas.map((d) => [d.id, d.tempos ?? null])]));
    if (publicado.value && onde(dados.value.espacos) !== onde(novos)) publicado.value = { ...publicado.value, actual: false };
    dados.value = { ...dados.value, espacos: novos };
    causas.value = [];
    if (!grelha.value) return problema.value.turmas.length ? gerar() : undefined;
    propostas.value = [];
    escolhida.value = -1;
    return undefined;
  }

  /** O corpo de PUT /horario com o horário actual. */
  const corpo = () => ({
    anoLectivo: dados.value.anoLectivo.id, aulasAoSabado: aulasAoSabado.value,
    indisponibilidades: Object.entries(indisponivel.value).map(([professor, dias]) => ({ professor, dias })),
    horarios: horariosDaGrelha(problema.value, grelha.value),
    trancadas: problema.value.turmas.filter((_, i) => problema.value.trancadas[i]).map((t) => t.id),
  });

  onBeforeUnmount(parar);
  return { dados, problema, aulasAoSabado, indisponivel, grelha, antiga, defeito, avaliacao, propostas, escolhida, fixas, nFixas, nTrancadas, aGerar, avanco, aAcabar, parado, porGravar, publicado, mexido, aviso, causas, mudancas, acertar, emChoque, espacosCheios, regrasNovas,
    carregar, verGravado, gerarDeNovo, gravado, mudarDia, mudarSabado, escolher, mudaTrancada, trancar, destrancarTodas, acabar, fixar, soltar, mover, porOposto, tirarOposto, anular, mudarSala, mudarHoras, mudarRegras, mudarEspacos, corpo };
}
