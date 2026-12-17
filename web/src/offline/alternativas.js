// Consultas que, sem internet, se respondem com outras respostas guardadas no aparelho.
import { respostasDe } from '@/offline/armazem.js';
import { semAcentos } from '@/util/pesquisa.js';

/**
 * Pesquisa de alunos sem rede: procura o nome (cada palavra em qualquer parte, como a API) ou o
 * n.º de processo em todas as listas de alunos guardadas. Devolve { dados, em } ou undefined.
 */
export async function procurarAlunosGuardados(uid, caminho, query) {
  const termo = String(query?.pesquisa ?? '').trim();
  if (caminho !== '/alunos' || !termo || query?.turma) return undefined;
  const listas = (await respostasDe(uid)).filter((r) => r.url.split('?')[0] === '/alunos' && Array.isArray(r.dados?.dados));
  if (!listas.length) return undefined;
  const alunos = new Map();
  for (const r of listas) for (const a of r.dados.dados) if (a?.id && !alunos.has(a.id)) alunos.set(a.id, a);
  const palavras = semAcentos(termo).split(/\s+/).filter(Boolean);
  const encontrados = [...alunos.values()].filter((a) => {
    const nome = semAcentos(a.nome ?? '');
    return palavras.every((p) => nome.includes(p)) || semAcentos(a.numeroProcesso ?? '').includes(semAcentos(termo));
  }).sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt'));
  const limite = Number(query.limite) || 20;
  return {
    dados: { dados: encontrados.slice(0, limite), pagina: 1, limite, total: encontrados.length },
    em: Math.min(...listas.map((r) => r.em)),
  };
}
