// Com rede, guarda no aparelho o que faz falta sem internet, com os mesmos pedidos que as páginas fazem (a resposta
// fica guardada com a mesma chave e a página abre-a sem rede):
//  - direcção, secretaria e coordenação: as turmas e todos os alunos (a pesquisa de alunos sem rede);
//  - professor: a sua área, as turmas onde lecciona (alunos, disciplinas e faltas) e as grelhas de notas do
//    trimestre aberto, para lançar notas e marcar faltas na sala sem rede.
// «Actualizar tudo agora» (página «Disponível sem internet») volta a correr tudo, com o progresso à vista.
import { reactive } from 'vue';
import { ligacao } from '@/offline/estado.js';
import { turmas as recursoTurmas } from '@/api/recursos/turmas.js';
import { professores } from '@/api/recursos/academico.js';
import { anosLectivos } from '@/api/recursos/estrutura.js';
import { faltas } from '@/api/recursos/faltas.js';
import { notas } from '@/api/recursos/notas.js';
import { alunos } from '@/api/recursos/alunos.js';

export const COM_LISTA_DE_ALUNOS = ['director', 'subdirector_pedagogico', 'subdirector_administrativo', 'secretaria', 'coordenador'];
/** No máximo, quantas grelhas de notas se guardam de uma vez (cada uma é um pedido). */
export const MAX_GRELHAS = 60;

/** O progresso da última preparação (mostrado em «Disponível sem internet»). */
export const preparacao = reactive({ aCorrer: false, feitos: 0, total: 0, falhas: 0, em: null });

let feito = '';
let aCorrer = null;

/** Os trimestres abertos do ano activo (ou o último, se nenhum estiver aberto). */
export function trimestresParaGuardar(anos) {
  const activo = anos.find((a) => a.activo);
  const lista = activo?.trimestres ?? [];
  const abertos = lista.filter((t) => t.aberto).map((t) => t.numero);
  if (abertos.length) return abertos;
  return lista.length ? [Math.max(...lista.map((t) => t.numero))] : [];
}

/**
 * Os pedidos que preparam o aparelho para um perfil (funções sem argumentos, para contar e correr uma a uma).
 * O professor precisa primeiro da sua área e dos anos lectivos para saber as turmas e o trimestre.
 */
async function pedidosDe(perfil) {
  if (COM_LISTA_DE_ALUNOS.includes(perfil)) {
    const lista = [() => recursoTurmas.listar()];
    // Todos os alunos da escola, 100 de cada vez (no máximo 3000)
    const primeira = await alunos.listar({ limite: 100, pagina: 1 });
    for (let pagina = 2; (pagina - 1) * 100 < Math.min(primeira.total ?? 0, 3000); pagina += 1) {
      lista.push(() => alunos.listar({ limite: 100, pagina }));
    }
    return lista;
  }
  if (perfil === 'professor') {
    const [area, anos] = await Promise.all([professores.eu(), anosLectivos.listar()]);
    const activo = anos.find((a) => a.activo);
    const trimestres = trimestresParaGuardar(anos);
    const lista = activo ? [() => recursoTurmas.listar({ anoLectivo: activo.id })] : [];
    let grelhas = 0;
    for (const t of area?.turmas ?? []) {
      lista.push(() => recursoTurmas.obter(t.id), () => recursoTurmas.atribuicoes(t.id), () => faltas.daTurma(t.id));
      if (t.ehDirectorTurma) for (const trimestre of trimestres) lista.push(() => faltas.daTurma(t.id, { trimestre }));
      if (t.avaliacao !== 'numerica') continue;
      for (const d of t.disciplinas ?? []) {
        for (const trimestre of trimestres) {
          if (grelhas >= MAX_GRELHAS) break;
          grelhas += 1;
          lista.push(() => notas.grelha(t.id, d.id, trimestre));
        }
      }
    }
    return lista;
  }
  return [];
}

/** Pedidos ao mesmo tempo: mais depressa numa rede boa, sem entupir uma rede fraca. */
export const EM_PARALELO = 3;

async function correr(perfil) {
  Object.assign(preparacao, { aCorrer: true, feitos: 0, total: 0, falhas: 0 });
  // Estes pedidos esperam pela rede: não servem os dados guardados quando a rede está lenta (api/cliente.js)
  ligacao.aPreparar = true;
  try {
    const lista = await pedidosDe(perfil);
    preparacao.total = lista.length;
    let proximo = 0;
    const trabalhador = async () => {
      while (proximo < lista.length) {
        const pedir = lista[proximo++];
        if (navigator.onLine === false) throw new Error('Sem rede');
        // Uma página que falha (por exemplo, sem permissão) não impede as outras
        await pedir().catch((e) => { if (e?.codigo === 'SEM_LIGACAO') throw e; preparacao.falhas += 1; });
        preparacao.feitos += 1;
      }
    };
    await Promise.all(Array.from({ length: Math.min(EM_PARALELO, lista.length) }, trabalhador));
    preparacao.em = Date.now();
    return true;
  } finally {
    preparacao.aCorrer = false;
    ligacao.aPreparar = false;
  }
}

/**
 * Prepara o aparelho para usar sem internet. Corre uma vez por sessão (e de novo com `forcar`, ao tocar em
 * «Actualizar tudo agora»). Sem rede não faz nada e tenta na próxima vez.
 */
export function prepararSemRede(auth, { forcar = false } = {}) {
  const u = auth.utilizador;
  if (!u || navigator.onLine === false) return Promise.resolve(false);
  if (aCorrer) return aCorrer;
  if (!forcar && feito === u.id) return Promise.resolve(false);
  feito = u.id;
  aCorrer = correr(u.perfil).catch(() => { feito = ''; return false; }).finally(() => { aCorrer = null; });
  return aCorrer;
}
