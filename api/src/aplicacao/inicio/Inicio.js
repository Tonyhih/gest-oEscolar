import { Inicio } from '../../dominio/inicio/index.js';

/**
 * Início da escola (director, secretaria e coordenador), Fase 3. Dependências (injecção manual pelo construtor):
 *   repositorio  RepositorioInicio da ligação do pedido (consultas)
 *   turmas       { listar(u) }  as turmas que o utilizador vê no ano activo
 *   pedidos      { acesso(escolaId), documentos(escolaId) }  os pedidos por tratar
 *   facturas     (escolaId) => o que a AGT recusou ou ainda não recebeu, em números, ou null
 *   perfil       { blocos(u) }  os blocos extra do início para este perfil (Fase 2, F2.4)
 *   camel, hoje  a conversão das linhas e o dia de hoje (AAAA-MM-DD)
 *
 * Responsabilidade única: monta o início. Inversão de dependências: sem SQL nem Express.
 */
export class InicioDaEscola {
  constructor({ repositorio, turmas, pedidos, facturas, perfil, camel, hoje }) {
    Object.assign(this, { repositorio, turmas, pedidos, facturas, perfil, camel, hoje });
  }

  async executar(u) {
    const c = this.repositorio.consultas;
    const blocos = this.perfil.blocos(u);
    const dia = this.hoje();
    const ano = await c.anoActivo(u.escolaId);
    const financas = blocos.includes('resumoFinancas')
      ? Inicio.resumoFinancas(this.camel(await c.resumoFinancas(u.escolaId, dia, dia.slice(0, 7))), dia.slice(0, 7)) : null;
    if (!ano) return Inicio.semAno(financas);

    const trimestre = Inicio.trimestreEmCurso(await c.trimestres(ano.id), dia);
    const professores = await c.professoresActivos(u.escolaId);
    const activas = (await this.turmas.listar(u)).filter((t) => t.estado === 'activo');
    const ids = activas.map((t) => t.id);
    const lista = Inicio.turmas(activas, await c.disciplinasPorAtribuir(ids), await c.publicados(ids));
    const pedidos = {
      acesso: blocos.includes('pedidosAcesso') ? await this.pedidos.acesso(u.escolaId) : 0,
      documentos: blocos.includes('pedidosDocumentos') ? await this.pedidos.documentos(u.escolaId) : { pendentes: 0, prontos: 0 },
    };
    const facturas = blocos.includes('facturasPorResolver') ? await this.facturas(u.escolaId) : null;
    return {
      anoLectivo: ano, trimestre, totais: Inicio.totais(lista, professores), turmas: lista,
      pendencias: { ...Inicio.pendencias(lista, trimestre, pedidos), ...(facturas ? { facturas } : {}) }, financas,
    };
  }
}
