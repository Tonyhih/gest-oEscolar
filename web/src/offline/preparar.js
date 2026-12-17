// Com rede, guarda no aparelho as listas que fazem falta sem internet (a pesquisa de alunos, por exemplo).
import { api } from '@/api/cliente.js';

const COM_LISTA_DE_ALUNOS = ['director', 'subdirector_pedagogico', 'subdirector_administrativo', 'secretaria', 'coordenador'];
let feito = '';

export async function prepararSemRede(auth) {
  const u = auth.utilizador;
  if (!u || navigator.onLine === false || feito === u.id || !COM_LISTA_DE_ALUNOS.includes(u.perfil)) return;
  feito = u.id;
  try {
    await api.get('/turmas');
    // Todos os alunos da escola, 100 de cada vez (no máximo 3000)
    for (let pagina = 1; pagina <= 30; pagina += 1) {
      const r = await api.get('/alunos', { limite: 100, pagina });
      if (pagina * 100 >= r.total) break;
    }
  } catch {
    feito = '';
  }
}
