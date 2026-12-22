// Recursos dos alunos, dos encarregados, das matrículas e dos documentos do aluno (Fase 5, F5.4). As vistas não
// conhecem os URLs da API; cada função recebe os identificadores do caminho e passa o resto (query, corpo, opções,
// nome do ficheiro) a api/cliente.js tal como as vistas o passavam, por isso a fila sem rede e as chaves de envio
// ficam iguais.
import { api, descarregar } from '@/api/cliente.js';

export const alunos = {
  /** Os alunos da escola, paginados (query: pesquisa, turma, pagina). */
  listar: (...resto) => api.get('/alunos', ...resto),
  /** Cria a ficha de um aluno. */
  criar: (...resto) => api.post('/alunos', ...resto),
  /** A ficha de um aluno. */
  obter: (alunoId, ...resto) => api.get(`/alunos/${alunoId}`, ...resto),
  /** Muda a ficha de um aluno. */
  actualizar: (alunoId, ...resto) => api.patch(`/alunos/${alunoId}`, ...resto),
  /** Grava os encarregados do aluno. */
  gravarEncarregados: (alunoId, ...resto) => api.put(`/alunos/${alunoId}/encarregados`, ...resto),
  /** O código de acesso do aluno ao portal. */
  darAcessoPortal: (alunoId, ...resto) => api.post(`/alunos/${alunoId}/codigo-acesso`, ...resto),
  /** O histórico escolar do aluno. */
  historico: (alunoId, ...resto) => api.get(`/alunos/${alunoId}/historico`, ...resto),
  /** Grava um ano do histórico escolar. */
  gravarHistorico: (alunoId, anoId, ...resto) => api.put(`/alunos/${alunoId}/historico/${anoId}`, ...resto),
};

export const encarregados = {
  /** Cria um encarregado. */
  criar: (...resto) => api.post('/encarregados', ...resto),
  /** Procura um encarregado pelo telefone (query: telefone). */
  porTelefone: (...resto) => api.get('/encarregados/por-telefone', ...resto),
  /** Dá ao encarregado o código de acesso ao portal. */
  codigoAcesso: (encarregadoId, ...resto) => api.post(`/encarregados/${encarregadoId}/codigo-acesso`, ...resto),
  /** Cria o utilizador do encarregado no portal. */
  criarUtilizadorPortal: (encarregadoId, ...resto) => api.post(`/encarregados/${encarregadoId}/utilizador-portal`, ...resto),
};

export const matriculas = {
  /** As matrículas (query: filtros). */
  listar: (...resto) => api.get('/matriculas', ...resto),
  /** Matricula um aluno existente numa turma. */
  matricular: (...resto) => api.post('/matriculas', ...resto),
  /** Ficha de matrícula de um aluno novo (aluno, encarregado e matrícula). */
  matricularNovo: (...resto) => api.post('/matriculas/novas', ...resto),
  /** Importa uma lista de alunos novos para uma turma. */
  importar: (...resto) => api.post('/matriculas/importacao', ...resto),
  /** Confirma a matrícula no ano seguinte. */
  confirmar: (...resto) => api.post('/matriculas/confirmacoes', ...resto),
  /** Muda o aluno de turma. */
  mudarTurma: (matriculaId, ...resto) => api.post(`/matriculas/${matriculaId}/mudar-turma`, ...resto),
  /** Anula a matrícula, com motivo. */
  anular: (matriculaId, ...resto) => api.post(`/matriculas/${matriculaId}/anular`, ...resto),
  /** Regista a desistência. */
  desistir: (matriculaId, ...resto) => api.post(`/matriculas/${matriculaId}/desistencia`, ...resto),
};

export const documentosAluno = {
  /** Os documentos emitidos para o aluno. */
  listar: (alunoId, ...resto) => api.get(`/alunos/${alunoId}/documentos`, ...resto),
  /** A prévia do certificado. */
  previaCertificado: (alunoId, ...resto) => api.get(`/alunos/${alunoId}/certificados/previa`, ...resto),
  /** Emite um certificado. */
  emitirCertificado: (alunoId, ...resto) => api.post(`/alunos/${alunoId}/certificados`, ...resto),
  /** Emite uma declaração. */
  emitirDeclaracao: (alunoId, ...resto) => api.post(`/alunos/${alunoId}/declaracoes`, ...resto),
  /** O termo de frequência em PDF (nome do ficheiro, query). */
  termoPdf: (alunoId, ...resto) => descarregar(`/alunos/${alunoId}/termo`, ...resto),
  /** O termo de exame em PDF (nome do ficheiro, query: anoLectivo, tipo, chamada, data). */
  termoExamePdf: (alunoId, ...resto) => descarregar(`/alunos/${alunoId}/termo-exame`, ...resto),
  /** A reimpressão de um documento emitido (nome do ficheiro). */
  documentoPdf: (documentoId, ...resto) => descarregar(`/documentos/${documentoId}/pdf`, ...resto),
};

/** Os pedidos deste módulo (método e caminho, com «:» nos parâmetros), para o teste que confirma que as vistas já não os escrevem. */
export const CAMINHOS = Object.freeze([["get", "/alunos"],
  ["post", "/alunos"],
  ["get", "/alunos/:"],
  ["patch", "/alunos/:"],
  ["put", "/alunos/:/encarregados"],
  ["post", "/alunos/:/codigo-acesso"],
  ["get", "/alunos/:/historico"],
  ["put", "/alunos/:/historico/:"],
  ["post", "/encarregados"],
  ["get", "/encarregados/por-telefone"],
  ["post", "/encarregados/:/codigo-acesso"],
  ["post", "/encarregados/:/utilizador-portal"],
  ["get", "/matriculas"],
  ["post", "/matriculas"],
  ["post", "/matriculas/novas"],
  ["post", "/matriculas/importacao"],
  ["post", "/matriculas/confirmacoes"],
  ["post", "/matriculas/:/mudar-turma"],
  ["post", "/matriculas/:/anular"],
  ["post", "/matriculas/:/desistencia"],
  ["get", "/alunos/:/documentos"],
  ["get", "/alunos/:/certificados/previa"],
  ["post", "/alunos/:/certificados"],
  ["post", "/alunos/:/declaracoes"],
  ["ficheiro", "/alunos/:/termo"],
  ["ficheiro", "/alunos/:/termo-exame"],
  ["ficheiro", "/documentos/:/pdf"]]);
