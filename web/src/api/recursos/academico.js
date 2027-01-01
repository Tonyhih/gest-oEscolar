// Recursos académicos da escola (Fase 5, F5.4): os professores e a distribuição, o acompanhamento dos trimestres,
// os estágios, o quadro de honra especial, os pedidos de documentos, os avisos à equipa e os painéis de início. As
// vistas não conhecem os URLs da API; cada função recebe os identificadores do caminho e passa o resto (query, corpo,
// opções, nome do ficheiro) a api/cliente.js tal como as vistas o passavam.
import { api, descarregar } from '@/api/cliente.js';

export const professores = {
  /** Os professores da escola. */
  listar: (...resto) => api.get('/professores', ...resto),
  /** A área do professor (as suas turmas e disciplinas). */
  eu: (...resto) => api.get('/professores/eu', ...resto),
  /** A distribuição das disciplinas pelos professores (query: anoLectivo). */
  distribuicao: (...resto) => api.get('/distribuicao', ...resto),
  /** O que mudou nas mini-pautas do professor, por quem e porquê (query: turma, disciplina, pagina, limite). */
  auditoria: (...resto) => api.get('/professores/eu/auditoria', ...resto),
  /** O horário do próprio professor. */
  horario: (...resto) => api.get('/professores/eu/horario', ...resto),
};

export const horario = {
  /** As turmas, os professores e o horário gravado (query: anoLectivo). */
  obter: (...resto) => api.get('/horario', ...resto),
  /** Grava o horário do ano inteiro. */
  gravar: (...resto) => api.put('/horario', ...resto),
  /** Grava as horas dos tempos de cada turno. */
  gravarHoras: (...resto) => api.put('/horario/horas', ...resto),
  /** Grava o que cada disciplina pede ao último tempo do dia: { disciplinas: [{ id, fimDoDia }] }, só as que mudam. */
  gravarRegras: (...resto) => api.put('/horario/regras-disciplinas', ...resto),
  /** Grava os espaços da escola: { espacos: [{ nome, capacidade, disciplinas: [{ id, tempos }] }] }, a lista toda. */
  gravarEspacos: (...resto) => api.put('/horario/espacos', ...resto),
  /** Publica o horário gravado: os professores, os alunos e os encarregados passam a vê-lo. */
  publicar: (...resto) => api.post('/horario/publicacao', ...resto),
  /** Retira o horário publicado. */
  retirar: (anoLectivoId, ...resto) => api.delete(`/horario/publicacao?anoLectivo=${anoLectivoId}`, ...resto),
  /** O horário gravado em PDF (nome do ficheiro, query: anoLectivo, vista, id). */
  pdf: (...resto) => descarregar('/horario/pdf', ...resto),
};

export const acompanhamento = {
  /** O acompanhamento da escola num trimestre (query: trimestre). */
  obter: (...resto) => api.get('/acompanhamento', ...resto),
  /** Lembra os professores das notas por lançar. */
  lembrarProfessores: (...resto) => api.post('/acompanhamento/lembretes', ...resto),
  /** O aproveitamento da escola em PDF (nome do ficheiro, query). */
  aproveitamentoPdf: (...resto) => descarregar('/acompanhamento/aproveitamento/pdf', ...resto),
};

export const estagios = {
  /** Os estágios (query: turma). */
  listar: (...resto) => api.get('/estagios', ...resto),
  /** Cria um estágio. */
  criar: (...resto) => api.post('/estagios', ...resto),
  /** Muda um estágio. */
  actualizar: (estagioId, ...resto) => api.patch(`/estagios/${estagioId}`, ...resto),
  /** Grava o trabalho de fim de curso do estágio. */
  gravarTfc: (estagioId, ...resto) => api.patch(`/estagios/${estagioId}/tfc`, ...resto),
};

export const quadroHonraEspecial = {
  /** O quadro de honra especial da escola. */
  obter: (...resto) => api.get('/quadro-honra/especial', ...resto),
  /** Grava o quadro de honra especial. */
  gravar: (...resto) => api.put('/quadro-honra/especial', ...resto),
  /** Grava a fotografia de um aluno do quadro. */
  gravarFotografia: (alunoId, ...resto) => api.put(`/quadro-honra/especial/fotografias/${alunoId}`, ...resto),
  /** Retira a fotografia de um aluno do quadro. */
  apagarFotografia: (alunoId, ...resto) => api.delete(`/quadro-honra/especial/fotografias/${alunoId}`, ...resto),
  /** Publica o quadro no portal. */
  publicar: (...resto) => api.post('/quadro-honra/especial/publicar', ...resto),
  /** Retira o quadro do portal. */
  retirar: (...resto) => api.post('/quadro-honra/especial/retirar', ...resto),
};

export const pedidosDocumentos = {
  /** Os pedidos de documentos à secretaria (query: estado, aluno). */
  listar: (...resto) => api.get('/pedidos-documentos', ...resto),
  /** Regista um pedido de documento. */
  criar: (...resto) => api.post('/pedidos-documentos', ...resto),
  /** Muda o estado de um pedido. */
  mudarEstado: (pedidoId, ...resto) => api.patch(`/pedidos-documentos/${pedidoId}`, ...resto),
};

export const inicio = {
  /** Os avisos da direcção à equipa. */
  avisosEquipa: (...resto) => api.get('/avisos-equipa', ...resto),
  /** Marca os avisos da equipa como lidos. */
  marcarAvisosLidos: (...resto) => api.post('/avisos-equipa/lidos', ...resto),
  /** O painel de início da escola. */
  escola: (...resto) => api.get('/inicio/escola', ...resto),
  /** O painel do director (query: filtros). */
  painel: (...resto) => api.get('/painel', ...resto),
};

/** Os pedidos deste módulo (método e caminho, com «:» nos parâmetros), para o teste que confirma que as vistas já não os escrevem. */
export const CAMINHOS = Object.freeze([["get", "/professores"],
  ["get", "/professores/eu"],
  ["get", "/distribuicao"],
  ["get", "/professores/eu/auditoria"],
  ["get", "/professores/eu/horario"],
  ["get", "/horario"],
  ["put", "/horario"],
  ["put", "/horario/horas"],
  ["put", "/horario/regras-disciplinas"],
  ["put", "/horario/espacos"],
  ["post", "/horario/publicacao"],
  ["delete", "/horario/publicacao?anoLectivo=:"],
  ["ficheiro", "/horario/pdf"],
  ["get", "/acompanhamento"],
  ["post", "/acompanhamento/lembretes"],
  ["ficheiro", "/acompanhamento/aproveitamento/pdf"],
  ["get", "/estagios"],
  ["post", "/estagios"],
  ["patch", "/estagios/:"],
  ["patch", "/estagios/:/tfc"],
  ["get", "/quadro-honra/especial"],
  ["put", "/quadro-honra/especial"],
  ["put", "/quadro-honra/especial/fotografias/:"],
  ["delete", "/quadro-honra/especial/fotografias/:"],
  ["post", "/quadro-honra/especial/publicar"],
  ["post", "/quadro-honra/especial/retirar"],
  ["get", "/pedidos-documentos"],
  ["post", "/pedidos-documentos"],
  ["patch", "/pedidos-documentos/:"],
  ["get", "/avisos-equipa"],
  ["post", "/avisos-equipa/lidos"],
  ["get", "/inicio/escola"],
  ["get", "/painel"]]);
