// Controladores que ainda não têm classe própria. Na Fase 3 todos os módulos passaram para src/controladores
// (um controller por módulo, com os casos de uso de src/aplicacao); aqui fica só a verificação de saúde.

/** Cria um controlador a partir de fn(req), que devolve o corpo da resposta. */
const acao = (fn, estado = 200) => async (req, res) => {
  const corpo = await fn(req, req.dados ?? {}, req.utilizador);
  if (estado === 204) return res.status(204).end();
  res.status(estado).json(corpo);
};

export const sistema = {
  saude: acao(async (req) => {
    await req.bd.query('SELECT 1');
    return { estado: 'ok' };
  }),
};
