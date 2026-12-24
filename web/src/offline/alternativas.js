// Consultas que, sem internet, se respondem com outras respostas guardadas no aparelho.
import { respostasDe } from '@/offline/armazem.js';
import { semAcentos } from '@/util/pesquisa.js';

/**
 * Pesquisa de alunos sem rede: procura o nome (cada palavra em qualquer parte, como a API) ou o
 * n.º de processo em todas as listas de alunos guardadas, e a turma escolhida no filtro. Devolve { dados, em } ou undefined.
 */
export async function procurarAlunosGuardados(uid, caminho, query) {
  const termo = String(query?.pesquisa ?? '').trim();
  const turma = query?.turma;
  if (caminho !== '/alunos' || (!termo && !turma)) return undefined;
  // As mais recentes primeiro: um aluno que mudou de turma conta com a turma da última lista
  const listas = (await respostasDe(uid)).filter((r) => r.url.split('?')[0] === '/alunos' && Array.isArray(r.dados?.dados))
    .sort((a, b) => b.em - a.em);
  if (!listas.length) return undefined;
  const alunos = new Map();
  for (const r of listas) for (const a of r.dados.dados) if (a?.id && !alunos.has(a.id)) alunos.set(a.id, a);
  // As listas guardadas por uma versão antiga não dizem a turma: não se pode afirmar que a turma está vazia
  if (turma && ![...alunos.values()].some((a) => 'turmaId' in a)) return undefined;
  const palavras = semAcentos(termo).split(/\s+/).filter(Boolean);
  const encontrados = [...alunos.values()].filter((a) => {
    if (turma && a.turmaId !== turma) return false;
    const nome = semAcentos(a.nome ?? '');
    return palavras.every((p) => nome.includes(p)) || semAcentos(a.numeroProcesso ?? '').includes(semAcentos(termo));
  }).sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt'));
  const limite = Number(query.limite) || 20;
  const pagina = Number(query.pagina) || 1;
  return {
    dados: { dados: encontrados.slice((pagina - 1) * limite, pagina * limite), pagina, limite, total: encontrados.length },
    em: Math.min(...listas.map((r) => r.em)),
  };
}
