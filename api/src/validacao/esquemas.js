import { problemaPalavraPasse } from './palavraPasse.js';
import { z } from 'zod';
import { data, email, estado, nota, notaOuNula, ramo, texto, trimestre, turno, uuid } from './comum.js';
import { normalizarTelefone as normalizar } from '../util/telefone.js';
import { municipioOficial, provinciaOficial } from '../dominio/angola.js';

// Os esquemas descartam campos desconhecidos (comportamento por omissão do Zod):
// por exemplo, "perfil" ou "escolaId" enviados pelo cliente nunca chegam aos serviços.

// ---------------------------------------------------------------- Autenticação
// «email» aceita o email, o nome de utilizador (4 números), o número de telemóvel (encarregados) ou o n.º de processo (alunos)
const emailOuTelefone = z.string().trim().toLowerCase().min(3, 'Indique o utilizador, o email, o telemóvel ou o n.º de processo.').max(200);
export const login = z.object({
  email: emailOuTelefone, palavraPasse: z.string().min(1).max(200),
  // Opção escolhida no ecrã de entrada (opcional, para os clientes que não a enviam)
  // «plataforma»: a entrada própria da administração da plataforma (só essa conta entra por ela, e só por ela)
  perfil: z.enum(['director', 'subdirector_pedagogico', 'subdirector_administrativo', 'coordenador', 'professor', 'secretaria', 'aluno', 'encarregado', 'plataforma']).optional(),
});
const novaPalavraPasse = z.string().min(8, 'Mínimo de 8 caracteres.').max(200)
  .superRefine((p, ctx) => { const m = p.length >= 8 && problemaPalavraPasse(p); if (m) ctx.addIssue({ code: 'custom', message: m }); });
export const alterarPalavraPasse = z.object({ actual: z.string().min(1), nova: novaPalavraPasse });

// ---------------------------------------------------------------- Acesso dos encarregados ao portal
const telefone = z.string().trim().min(9, 'Número de telemóvel inválido.').max(25)
  .refine((t) => /^\d{9,15}$/.test(normalizar(t)), 'Número de telemóvel inválido.');
const codigo = z.string().trim().min(4).max(30);
export const activarConta = z.object({ telefone, codigo, palavraPasse: novaPalavraPasse });
export const recuperarConta = z.object({ telefone, codigo, palavraPasse: novaPalavraPasse });
export const pedidoAcesso = z.object({ nome: texto(3, 120), numeroProcesso: texto(3, 40), telefone });
export const resolverPedido = z.object({ aprovar: z.boolean() });
// Alunos: entram com o n.º de processo
const numeroProcesso = z.string().trim().min(3, 'Indique o n.º de processo.').max(40);
export const activarContaAluno = z.object({ numeroProcesso, codigo, palavraPasse: novaPalavraPasse });
export const recuperarContaAluno = z.object({ numeroProcesso, codigo, palavraPasse: novaPalavraPasse });
export const filtroTelefone = z.object({ telefone });

// ---------------------------------------------------------------- Estatística anónima dos aparelhos
// Só o nome e a versão principal do browser e do sistema (web/src/util/aparelho.js); nada que identifique a pessoa
export const aparelhoAnonimo = z.object({
  browser: z.enum(['Chrome', 'Edge', 'Samsung Internet', 'Opera', 'Firefox', 'Safari', 'Outro']),
  versao: z.string().regex(/^(\d{1,3}(\.\d{1,2})?)?$/),
  sistema: z.enum(['Android', 'iOS', 'Windows', 'macOS', 'ChromeOS', 'Linux', 'Outro']),
  versaoSistema: z.string().regex(/^\d{0,2}$/),
  movel: z.boolean(),
  semGapFlex: z.boolean(),
  comPolyfills: z.boolean(),
}).strict();
export const filtroEstatistica = z.object({ dias: z.coerce.number().int().min(1).max(365).default(30) });

// ---------------------------------------------------------------- Plataforma
// Província e município da escola: só da lista oficial (Lei n.º 14/24); grava-se sempre o nome oficial,
// mesmo que chegue escrito de outra maneira («HUILA» → «Huíla»).
const comLocalOficial = (esquema) => esquema.transform((d, ctx) => {
  const provincia = provinciaOficial(d.provincia);
  if (!provincia) {
    ctx.addIssue({ code: 'custom', path: ['provincia'], message: 'Escolha a província da lista.' });
    return z.NEVER;
  }
  const municipio = municipioOficial(provincia, d.municipio);
  if (!municipio) {
    ctx.addIssue({ code: 'custom', path: ['municipio'], message: `Escolha um município da província ${provincia}.` });
    return z.NEVER;
  }
  return { ...d, provincia, municipio };
});
export const escola = comLocalOficial(z.object({
  // Sem código: gera-se ao gravar, pela província (HLA-01). Um código enviado por um cliente antigo é ignorado.
  nome: texto(3),
  provincia: texto(2, 60), municipio: texto(2, 60), natureza: z.enum(['publica', 'privada', 'comparticipada']),
  ciclos: z.array(z.enum(['primario', 'i_ciclo', 'ii_ciclo_geral', 'ii_ciclo_tecnico'])).min(1),
}));
// Nome da escola registada (corrigir ou actualizar, administração da plataforma)
export const nomeEscola = z.object({ nome: texto(3) }).strict();
export const localEscola = comLocalOficial(z.object({ provincia: texto(2, 60), municipio: texto(2, 60) }).strict());
// Logótipo já reduzido no navegador, como «data:image/png;base64,...» (o serviço confirma o tipo e o tamanho)
export const logotipo = z.object({ imagem: z.string().max(100000, 'O logótipo é grande demais.') }).strict();
export const sairPendente = z.object({ jti: uuid }).strict();

// Email: a ligação recebida (código de 43 caracteres) e o email de quem se esqueceu da palavra-passe
const codigoLigacao = z.string().trim().min(20, 'Ligação incompleta.').max(200);
export const codigoEmail = z.object({ codigo: codigoLigacao }).strict();
export const esqueciPalavraPasse = z.object({ email: z.string().trim().toLowerCase().email('Indique um email válido.').max(200) }).strict();
export const reporPorEmail = z.object({ codigo: codigoLigacao, palavraPasse: novaPalavraPasse }).strict();
export const estadoEscola = z.object({ estado });
// Telemóvel da equipa (para entrar): sem o +244, com ou sem espaços; gravado normalizado (244923456789)
const telefoneNormalizado = z.preprocess((v) => (typeof v === 'number' ? String(v) : v), z.string().trim().max(25)
  .refine((t) => /^\d{9,15}$/.test(normalizar(t)), 'Número de telemóvel inválido.').transform(normalizar));
const telefoneEquipa = z.preprocess((v) => (v === '' || v === null ? undefined : v), telefoneNormalizado.optional());
// Conta nova do director (criada pela plataforma): nome, email e o telemóvel com que também entra (opcional)
export const pessoaConta = z.object({ nome: texto(3), email, telefone: telefoneEquipa });
// Mudar de director: uma pessoa da equipa (utilizadorId) ou uma conta nova (nome e email);
// «anterior» diz o que acontece ao director actual: desactivar a conta ou ficar com outra função
export const mudarDirector = z.object({
  novo: z.union([z.object({ utilizadorId: uuid }).strict(), pessoaConta.strict()], { message: 'Escolha uma pessoa da equipa ou indique o nome e o email.' }),
  anterior: z.enum(['desactivar', 'subdirector_pedagogico', 'subdirector_administrativo', 'secretaria', 'coordenador', 'professor'])
    .default('desactivar'),
}).strict();
// Redefinir a palavra-passe do director: sem utilizadorId, é o director activo da escola. O pedido assinado e
// carimbado pelo director (PDF ou fotografia, «data:...;base64,...») é opcional; o tipo e o tamanho
// confirmam-se no serviço
export const redefinirPalavraPasseDirector = z.object({
  utilizadorId: uuid.optional(),
  pedido: z.object({
    ficheiro: z.string({ message: 'Anexe o pedido assinado e carimbado pelo director.' }).max(1100000, 'O pedido assinado é grande demais.'),
    nome: z.string().trim().max(200).optional(),
  }).strict().optional(),
}).strict();
export const notaPedidoPalavraPasse = z.object({ utilizadorId: uuid.optional() });
export const paramsPedidoPalavraPasse = z.object({ id: uuid, pedidoId: uuid });

// ---------------------------------------------------------------- Cobrança e acesso restrito (plataforma)
const precoAluno = z.number({ message: 'Indique o preço por aluno.' }).min(0, 'O preço não pode ser negativo.').max(1e8)
  .multipleOf(0.01, 'No máximo 2 casas decimais.');
// A obrigatoriedade do pedido assinado muda-se no acesso restrito (pedidoObrigatorio)
export const definicoesPlataforma = z.object({ precoAluno }).strict();
// Acesso restrito: entra-se confirmando outra vez a palavra-passe do administrador
export const entrarAcessoRestrito = z.object({ palavraPasse: z.string().min(1, 'Escreva a sua palavra-passe.').max(200) }).strict();
export const pedidoObrigatorio = z.object({ pedidoAssinadoObrigatorio: z.boolean() }).strict();
// null volta a usar o preço da plataforma
export const precoEscola = z.object({ precoAluno: precoAluno.nullable() }).strict();
export const novaNotaCobranca = z.object({
  referencia: texto(3, 120),
  observacao: z.string().trim().max(500).optional(),
}).strict();
export const filtroNotasCobranca = z.object({
  escola: uuid.optional(),
  estado: z.enum(['por_pagar', 'paga']).optional(),
});
export const pagamentoNotaCobranca = z.object({ paga: z.boolean(), data: data.optional() }).strict();
export const filtroAuditoriaPlataforma = z.object({
  escola: uuid.optional(),
  entidade: z.string().trim().max(40).optional(),
  de: data.optional(),
  ate: data.optional(),
  pagina: z.coerce.number().int().min(1).default(1),
  limite: z.coerce.number().int().min(1).max(100).default(25),
});

// ---------------------------------------------------------------- Utilizadores
// O sistema gera o nome de utilizador (4 números) e a palavra-passe: o email é opcional
export const novoUtilizador = z.object({
  nome: texto(3), email: z.preprocess((v) => (v === '' || v === null ? undefined : v), email.optional()), telefone: telefoneEquipa,
  perfil: z.enum(['subdirector_pedagogico', 'subdirector_administrativo', 'secretaria', 'coordenador', 'professor']),
});
// Lista em Excel: nome, n.º de agente, telemóvel, email e perfil (opcionais; sem perfil, é professor)
export const importarUtilizadores = z.object({
  linhas: z.array(z.object({
    nome: texto(3), numeroAgente: z.preprocess((v) => (v === '' || v === null ? undefined : String(v).trim()), texto(1, 30).optional()),
    email: z.preprocess((v) => (v === '' || v === null ? undefined : v), email.optional()), telefone: telefoneEquipa,
    perfil: novoUtilizador.shape.perfil.default('professor'),
  })).min(1).max(300),
});
// telefone: '' ou null tira o número da conta
export const actualizarUtilizador = z.object({
  nome: texto(3).optional(), estado: estado.optional(),
  telefone: z.preprocess((v) => (v === '' ? null : v), z.union([z.null(), telefoneNormalizado]).optional()),
});
export const filtroUtilizadores = z.object({
  perfil: z.enum(['director', 'subdirector_pedagogico', 'subdirector_administrativo', 'secretaria', 'coordenador', 'professor']).optional(),
});

// ---------------------------------------------------------------- Estrutura
// aberto: só conta quando os trimestres são abertos à mão; prolongadoAte: prazo da escola para lá do fim
const trimestreAno = z.object({ numero: z.number().int().min(1).max(3), inicio: data, fim: data, aberto: z.boolean().default(false),
  prolongadoAte: data.nullable().optional() });
export const anoLectivo = z.object({
  designacao: z.string().regex(/^\d{4}\/\d{4}$/, 'Formato 2026/2027.'),
  trimestres: z.array(trimestreAno).length(3),
  // Os trimestres abrem e fecham sozinhos pelas datas (por omissão nos anos novos)
  trimestresPelasDatas: z.boolean().optional(),
});
export const prolongamentoTurma = z.object({ ate: data.nullable() });
export const actualizarAno = anoLectivo.partial();

const configAvaliacao = {
  escalaMaxima: z.union([z.literal(10), z.literal(20)]).optional(),
  notaMinimaAprovacao: z.number().min(0).max(20).optional(),
  minimoNegativa: z.number().min(0).max(20).optional(),
  maxNegativas: z.number().int().min(0).max(10).optional(),
  classeDeExame: z.boolean().optional(),
  avaliacaoQualitativa: z.boolean().optional(),
  apenasEstagio: z.boolean().optional(),
  // Pesos (%) das 5 avaliações contínuas no MAC; um peso 0 deixa essa AC de fora
  pesosAc: z.array(z.number().int().min(0).max(100)).length(5)
    .refine((p) => p.reduce((a, b) => a + b, 0) === 100, 'Os pesos têm de somar 100%.').optional(),
};
export const classe = z.object({
  codigo: z.enum(['INI', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13']), ramo: ramo.optional(), ...configAvaliacao,
});
export const configClasse = z.object({ ...configAvaliacao, estado: estado.optional() });

export const curso = z.object({ nome: texto(3), sigla: texto(1, 10), ramo, coordenador: uuid.optional() });
export const actualizarCurso = curso.partial().extend({ estado: estado.optional() });
export const disciplina = z.object({ nome: texto(2), sigla: texto(1, 10) });
export const actualizarDisciplina = disciplina.partial().extend({ estado: estado.optional() });

const disciplinasPlano = z.array(z.object({
  disciplina: uuid, cargaHorariaSemanal: z.number().int().min(1).max(20).optional(), chave: z.boolean().default(false),
  // Componente de formação (II Ciclo), para agrupar as disciplinas no certificado
  componente: z.enum(['geral', 'especifica', 'opcao', 'sociocultural', 'cientifica', 'tecnica']).nullable().optional(),
})).min(1);
export const plano = z.object({ classe: uuid, curso: uuid.optional(), disciplinas: disciplinasPlano });
export const substituirPlano = z.object({ disciplinas: disciplinasPlano });
export const filtroPlanos = z.object({ classe: uuid, curso: uuid.optional() });

// Catálogo nacional dos planos curriculares (códigos de texto, como c001 e d001)
const codigoCatalogo = z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/, 'Código do catálogo inválido.');
const codigoClasse = z.enum(['INI', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13']);
export const paramsGrelhaCatalogo = z.object({ codigo: codigoCatalogo, classe: codigoClasse });
// Cada linha é uma disciplina do catálogo (catalogo) ou uma que a escola já tem (disciplina), nunca as duas
const linhaDoCatalogo = z.object({
  catalogo: codigoCatalogo.optional(), disciplina: uuid.optional(),
  cargaHorariaSemanal: z.number().int().min(1).max(20).optional(), chave: z.boolean().default(false),
  componente: z.enum(['geral', 'especifica', 'opcao', 'sociocultural', 'cientifica', 'tecnica']).nullable().optional(),
}).refine((l) => Boolean(l.catalogo) !== Boolean(l.disciplina), { message: 'Indique a disciplina do catálogo ou a da escola.' });
export const planoDoCatalogo = z.object({ classe: uuid, catalogoCurso: codigoCatalogo, disciplinas: z.array(linhaDoCatalogo).min(1).max(40) });
export const prepararTurmaDoCatalogo = z.object({ catalogoCurso: codigoCatalogo, classe: codigoClasse });

// ---------------------------------------------------------------- Pessoas
export const aluno = z.object({
  numeroProcesso: texto(1, 30).optional(),
  nome: texto(3),
  dataNascimento: data,
  sexo: z.enum(['M', 'F']),
  documento: z.object({ tipo: z.enum(['bi', 'cedula', 'passaporte']), numero: texto(3, 30) }).nullable().optional(),
  naturalidade: texto(2, 100).optional(),
  morada: texto(2, 300).optional(),
  telefone: texto(9, 20).optional(),
  // Pedidos pelo termo e pelos certificados do MED
  nomePai: texto(3).optional(),
  nomeMae: texto(3).optional(),
  municipioNaturalidade: texto(2, 100).optional(),
  provinciaNaturalidade: texto(2, 100).optional(),
  documentoEmissaoLocal: texto(2, 100).optional(),
  // «passado pelo …» (Arquivo de Identificação, Direcção Nacional de Identificação, SME…)
  documentoEmissaoEntidade: texto(3, 120).optional(),
  documentoEmissaoData: data.optional(),
  nacionalidade: texto(2, 60).optional(),
});
export const actualizarAluno = aluno.partial().extend({ estado: estado.optional() });
export const filtroAlunos = z.object({
  pesquisa: z.string().trim().max(100).optional(), turma: uuid.optional(),
  pagina: z.coerce.number().int().min(1).default(1), limite: z.coerce.number().int().min(1).max(100).default(20),
});
export const encarregadosAluno = z.array(z.object({
  encarregado: uuid, parentesco: texto(2, 40), principal: z.boolean().default(false),
})).max(5);
export const encarregado = z.object({
  nome: texto(3), telefone: texto(9, 20).optional(), email: email.optional(), documento: texto(3, 30).optional(), profissao: texto(2, 100).optional(),
});
export const filtroPesquisa = z.object({ pesquisa: z.string().trim().max(100).optional() });
export const professor = z.object({
  utilizador: uuid, numeroAgente: texto(1, 30).optional(), habilitacoes: texto(2, 200).optional(), disciplinas: z.array(uuid).optional(),
});
export const actualizarProfessor = professor.omit({ utilizador: true }).partial();

// ---------------------------------------------------------------- Turmas e matrículas
export const autorizarTurmas = z.object({ pedagogico: z.boolean().optional(), administrativo: z.boolean().optional(), secretaria: z.boolean().optional() })
  .refine((d) => d.pedagogico !== undefined || d.administrativo !== undefined || d.secretaria !== undefined, 'Indique pelo menos uma autorização.');
export const turma = z.object({
  anoLectivo: uuid, classe: uuid, curso: uuid.optional(), nome: texto(1, 10), turno,
  sala: texto(1, 30).optional(), capacidade: z.number().int().min(1).max(80), directorTurma: uuid.optional(),
});
export const actualizarTurma = z.object({
  nome: texto(1, 10).optional(), turno: turno.optional(), sala: texto(1, 30).optional(),
  capacidade: z.number().int().min(1).max(80).optional(), directorTurma: uuid.nullable().optional(), // null retira o director de turma
  estado: estado.optional(),
});
export const filtroTurmas = z.object({ anoLectivo: uuid.optional(), classe: uuid.optional(), turno: turno.optional() });
export const filtroDistribuicao = z.object({ anoLectivo: uuid.optional() });
export const atribuicoes = z.array(z.object({ disciplina: uuid, professor: uuid }));
// Horário automático: um lugar é a posição na semana, de 0 (segunda, 1.º tempo) a 35 (sábado, 6.º tempo)
export const filtroHorario = z.object({ anoLectivo: uuid.optional() });
export const anoDoHorario = z.object({ anoLectivo: uuid });
const horasDoTurno = z.object({
  inicio: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Hora inválida.'), duracao: z.number().int().min(20).max(90),
  pausa: z.number().int().min(0).max(30), intervalo: z.number().int().min(0).max(60), intervaloDepois: z.number().int().min(1).max(5),
});
export const horasTempos = z.object({ manha: horasDoTurno, tarde: horasDoTurno, noite: horasDoTurno });
export const horarioPdf = z.object({ anoLectivo: uuid.optional(), vista: z.enum(['turmas', 'professores']), id: uuid.optional() });
export const horario = z.object({
  anoLectivo: uuid,
  aulasAoSabado: z.boolean(),
  indisponibilidades: z.array(z.object({ professor: uuid, dias: z.array(z.number().int().min(1).max(6)).max(6) })).max(1000),
  horarios: z.array(z.object({
    turma: uuid,
    disciplinas: z.array(z.object({ disciplina: uuid, lugares: z.array(z.number().int().min(0).max(35)).max(36) })).max(40),
  })).max(300),
});

export const matricula = z.object({ aluno: uuid, turma: uuid });
// Sem telemóvel: o acesso ao portal é um utilizador gerado (n.º de processo do educando + dois algarismos)
const encarregadoFicha = z.object({ nome: texto(3), telefone: texto(9, 20).optional(), parentesco: texto(2, 40).default('Encarregado(a)') });
// acessoPortal: cria logo o código de activação do encarregado (a ficha da secretaria envia-o marcado)
export const novaMatricula = z.object({ aluno, encarregado: encarregadoFicha.optional(), turma: uuid, acessoPortal: z.boolean().default(false) });
export const importacao = z.object({
  turma: uuid,
  alunos: z.array(z.object({
    nome: texto(3), dataNascimento: data, sexo: z.enum(['M', 'F']),
    encarregadoNome: texto(3).optional(), encarregadoTelefone: texto(9, 20).optional(), parentesco: texto(2, 40).optional(),
  })).min(1, 'A lista está vazia.').max(100, 'No máximo 100 alunos de cada vez.'),
});
export const confirmacao = z.object({ matriculaAnterior: uuid, turma: uuid });
export const mudarTurma = z.object({ turma: uuid, motivo: texto(3, 500) });
export const motivo = z.object({ motivo: texto(3, 500) });
export const filtroMatriculas = z.object({ anoLectivo: uuid.optional(), turma: uuid.optional() });

// ---------------------------------------------------------------- Avaliação
export const paramsTurmaDisciplina = z.object({ id: uuid, disciplinaId: uuid });
export const paramsTurmaTrimestre = z.object({ id: uuid, n: trimestre });
export const paramsTrimestre = z.object({ n: trimestre });
// Publicação em lote: as turmas escolhidas no acompanhamento
export const publicarVariasTurmas = z.object({ turmas: z.array(uuid).min(1).max(100) });
export const queryTrimestre = z.object({ trimestre });
export const queryTrimestreOpcional = z.object({ trimestre: trimestre.optional() });
// Quadro de honra: um trimestre (1, 2, 3) ou o ano lectivo; na escola, opcionalmente uma turma
const periodoQuadro = z.enum(['1', '2', '3', 'ano'], { message: 'Período inválido: 1, 2, 3 ou ano.' })
  .transform((v) => (v === 'ano' ? 'ano' : Number(v)));
export const queryQuadroHonra = z.object({ periodo: periodoQuadro.optional(), turma: uuid.optional() });
export const queryQuadroHonraPortal = z.object({ periodo: periodoQuadro.optional() });
// Quadro de honra especial (publicado no portal, com fotografias)
export const quadroHonraEspecial = z.object({ periodo: periodoQuadro, titulo: texto(3, 120) });
// Fotografia já reduzida no navegador, como «data:image/jpeg;base64,...» (o serviço confirma o tipo e o tamanho)
export const fotografiaQuadro = z.object({ imagem: z.string().max(100000, 'A fotografia é grande demais.') });
export const paramsAlunoFotografia = z.object({ id: uuid, aluno: uuid });
// Acesso mestre do director: justificação obrigatória quando o trimestre está fechado ou publicado
const justificacao = texto(10, 500).optional();
export const queryJustificacao = z.object({ justificacao });
// versao (opcional, F0.10): a última alteração da grelha que a pessoa conhece (o maior actualizadoEm das linhas);
// se outra pessoa gravou depois disso, o servidor responde 409 CONFLITO_VERSAO. Sem versao, grava como antes.
export const queryLancamento = z.object({ trimestre, justificacao, versao: z.iso.datetime({ offset: true }).optional() });
// O MAC não é lançado: é a média ponderada das 5 avaliações contínuas (ac). Um "mac" enviado é ignorado.
export const notasLote = z.array(z.object({
  matricula: uuid, ac: z.array(notaOuNula).length(5).optional(), npp: notaOuNula.optional(), npt: notaOuNula.optional(),
})).min(1).max(100);
export const examesLote = z.array(z.object({ matricula: uuid, exame: nota })).min(1).max(100);
export const descritivasLote = z.array(z.object({ matricula: uuid, texto: texto(1, 2000) })).min(1).max(100);
export const correccao = z.object({
  campo: z.enum(['ac1', 'ac2', 'ac3', 'ac4', 'ac5', 'mac', 'npp', 'npt', 'exame']), valor: nota,
  justificacao: texto(10, 500).describe('Mínimo de 10 caracteres.'),
});
// ---------------------------------------------------------------- Conselho de notas
const presentes = z.array(uuid).max(40);
export const abrirConselho = z.object({ data, presentes: presentes.optional() });
export const actualizarConselho = z.object({
  data: data.optional(), presentes: presentes.optional(), observacoes: z.string().trim().max(4000).nullable().optional(),
});
// O dia do conselho em que o director de turma pode editar e votar (sem dia, hoje)
export const libertarConselho = z.object({ dia: data.optional() });
// valores = 0 retira o voto; senão tem de ser o que falta para a nota mínima da classe (o caso de uso verifica)
export const votosConselho = z.array(z.object({
  matricula: uuid, disciplina: uuid, valores: z.number().int().min(0).max(20),
  justificacao: z.string().trim().max(500).optional(),
})).min(1).max(200);
export const formatoRelatorio = z.object({ formato: z.enum(['json', 'pdf']).default('json') });

export const formatoPauta = z.object({ formato: z.enum(['json', 'csv', 'pdf']).default('json') });
export const formatoPautaTrimestral = z.object({ formato: z.enum(['json', 'pdf']).default('json') });
// Contactos: '' apaga o valor (null); ausente mantém-no
const contacto = (min, max) => z.union([z.literal(''), texto(min, max)]).optional();
export const dadosEscola = z.object({
  decretoCriacao: texto(3, 120).optional(), limiteAvisoFaltas: z.number().int().min(1).max(30).optional(),
  telefone: contacto(6, 40), emailContacto: z.union([z.literal(''), z.string().trim().toLowerCase().email('Email inválido.').max(200)]).optional(),
  morada: contacto(3, 200), horarioAtendimento: contacto(3, 120), instrucoesPagamento: contacto(3, 500),
  propinasNoPortalAluno: z.boolean().optional(),
  // Certificados (DE 479/18): quem dá o visto ('' apaga), a fórmula do técnico médio e a data de nascimento
  vistoNome: contacto(3, 120), formulaCfcTecnico: z.enum(['2pc_pap', '4ma_pap_nec']).optional(),
  certificadoMostraNascimento: z.boolean().optional(),
});
export const queryAnoLectivo = z.object({ anoLectivo: uuid.optional() });
const cicloCertificado = z.enum(['primario', 'i_ciclo', 'ii_ciclo_geral', 'ii_ciclo_tecnico', 'i_ciclo_tecnico']);
export const queryCiclo = z.object({ ciclo: cicloCertificado });
export const certificado = z.object({
  ciclo: cicloCertificado, livroRegisto: texto(1, 30).optional(), folhaRegisto: texto(1, 20).optional(), conferidoPor: texto(3).optional(),
  rascunho: z.boolean().default(false),
});

// ---------------------------------------------------------------- Faltas
// versao (opcional): como nas notas, a última alteração das faltas da aula que a pessoa conhece (versaoAula das linhas);
// se mudaram depois disso, o servidor responde 409 CONFLITO_VERSAO. Sem versao, grava como antes. A aula sem faltas à vista
// tem a versão 1970-01-01T00:00:00.000Z: muda se entretanto alguém marcou faltas.
export const queryData = z.object({ data, versao: z.iso.datetime({ offset: true }).optional() });
export const faltaDisciplinar = z.object({ matricula: uuid, data, ocorrencia: texto(3, 300) });
export const lembrarProfessores = z.object({ trimestre: trimestre.optional() });
export const lerAvisos = z.object({ avisos: z.array(uuid).max(100).optional() });
export const faltasLote = z.array(uuid).max(100);
export const filtroFaltas = z.object({ aluno: uuid.optional(), trimestre: trimestre.optional() });

// ---------------------------------------------------------------- Comunicados livres
// Os perfis do portal que um comunicado pode ter como destino (o portal resolve o feed por estes).
export const PERFIS_COMUNICADO = ['aluno', 'encarregado'];
// Um destino do comunicado. «escola» não leva alvo; «perfil» leva o código do perfil; «turma» e «nivel»
// levam o id da turma ou da classe (nível).
const destinoComunicado = z.object({
  tipo: z.enum(['escola', 'nivel', 'turma', 'perfil']),
  ref: z.string().trim().min(1).max(60).optional(),
}).superRefine((d, ctx) => {
  if (d.tipo === 'escola') return;
  if (!d.ref) { ctx.addIssue({ code: 'custom', path: ['ref'], message: 'Indique o alvo do destino.' }); return; }
  if (d.tipo === 'perfil' && !PERFIS_COMUNICADO.includes(d.ref)) ctx.addIssue({ code: 'custom', path: ['ref'], message: 'Perfil inválido.' });
  if ((d.tipo === 'turma' || d.tipo === 'nivel') && !uuid.safeParse(d.ref).success) {
    ctx.addIssue({ code: 'custom', path: ['ref'], message: 'Identificador inválido.' });
  }
});
const destinosComunicado = z.array(destinoComunicado).min(1, 'Escolha pelo menos um destino.').max(50);
const publicarEm = z.iso.datetime({ offset: true });
export const comunicado = z.object({
  titulo: texto(3, 120), mensagem: texto(1, 4000), destinos: destinosComunicado,
  fixado: z.boolean().optional(), requerConfirmacao: z.boolean().optional(), publicarEm: publicarEm.nullable().optional(),
});
export const comunicadoEdicao = z.object({
  titulo: texto(3, 120).optional(), mensagem: texto(1, 4000).optional(), destinos: destinosComunicado.optional(),
  fixado: z.boolean().optional(), requerConfirmacao: z.boolean().optional(), publicarEm: publicarEm.nullable().optional(),
});
// Marcar comunicados como lidos (ou todos); «confirmar» para os que pedem confirmação de leitura.
export const lerComunicados = z.object({ comunicados: z.array(uuid).max(100).optional(), confirmar: z.boolean().optional() });

// ---------------------------------------------------------------- Estágio e TFC (RF40–RF43) e painel (RF38)
export const estagio = z.object({
  matricula: uuid, entidade: texto(2, 200), orientadorEntidade: texto(2, 120).optional(),
  orientadorEscola: uuid.optional(), inicio: data, fim: data.optional(),
});
export const actualizarEstagio = z.object({
  entidade: texto(2, 200).optional(), orientadorEntidade: texto(2, 120).optional(), orientadorEscola: uuid.optional(),
  inicio: data.optional(), fim: data.nullable().optional(), estado: z.enum(['a_decorrer', 'concluido']).optional(),
  nota: nota.nullable().optional(),
});
export const tfc = z.object({
  tema: texto(3, 300).optional(), orientador: uuid.optional(), dataDefesa: data.optional(),
  juri: z.array(texto(2, 120)).max(5).optional(), nota: nota.nullable().optional(),
});
export const filtroAno = z.object({ anoLectivo: uuid.optional() });
export const acessoPortal = z.object({ email });
// Utilizador do encarregado sem telemóvel: aluno = o educando que dá o nome (opcional; senão, o primeiro)
export const utilizadorEncarregado = z.object({ aluno: uuid.optional() }).strict();
const kwanzas = z.number().positive().max(1e9).multipleOf(0.01, 'No máximo 2 casas decimais.');
export const rubrica = z.object({
  nome: texto(3, 120), tipo: z.enum(['propina', 'emolumento', 'outro']), valor: kwanzas, classe: uuid.optional(),
  meses: z.array(z.number().int().min(1).max(12)).min(1).max(12).optional(),
  diaVencimento: z.number().int().min(1).max(28).optional(), multaPercentagem: z.number().min(0).max(100).optional(),
  anoLectivo: uuid.optional(),
});
export const actualizarRubrica = z.object({
  nome: texto(3, 120).optional(), valor: kwanzas.optional(), diaVencimento: z.number().int().min(1).max(28).optional(),
  multaPercentagem: z.number().min(0).max(100).optional(), activa: z.boolean().optional(),
});
export const cobranca = z.object({ rubrica: uuid, descricao: texto(3, 200).optional(), vencimento: data.optional() });
export const pagamento = z.object({
  cobrancas: z.array(uuid).min(1).max(24), metodo: z.enum(['numerario', 'transferencia', 'multicaixa', 'deposito', 'outro']),
  referencia: texto(1, 60).optional(), dataPagamento: data.optional(),
});
export const datasProvas = z.object({ npp: data.nullable().optional(), npt: data.nullable().optional() });
export const queryBoletim = z.object({ trimestre: trimestre.optional() });
export const queryMes = z.object({ mes: z.string().regex(/^\d{4}-\d{2}$/, 'Formato aaaa-mm.').optional() });
export const filtroDividas = z.object({ turma: uuid.optional() });
export const pedidoDocumento = z.object({
  aluno: uuid, tipo: z.enum(['declaracao_frequencia', 'declaracao_notas', 'certificado', 'termo', 'historico', 'outro']),
  descricao: texto(1, 300).optional(), requerente: texto(2, 120).optional(), telefone: texto(9, 30).optional(), prazo: data.optional(),
});
export const estadoPedidoDocumento = z.object({ estado: z.enum(['pendente', 'pronto', 'entregue', 'cancelado']) });
export const filtroPedidosDocumentos = z.object({
  estado: z.enum(['abertos', 'todos', 'pendente', 'pronto', 'entregue', 'cancelado']).optional(), aluno: uuid.optional(),
});
export const declaracao = z.object({
  tipo: z.enum(['frequencia', 'notas']), finalidade: texto(3, 200).optional(), anoLectivo: uuid.optional(),
});
export const paramsHistorico = z.object({ id: uuid, classe: z.enum(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12']) });
export const historicoClasse = z.object({
  anoLectivo: z.string().regex(/^\d{4}\/\d{4}$/, 'Formato 2024/2025.'),
  escolaOrigem: texto(3, 200).optional(),
  notas: z.array(z.object({ disciplina: uuid, notaFinal: z.number().int('Nota final inteira.').min(0).max(20) })).min(1).max(30),
});

// ---------------------------------------------------------------- Auditoria
// As alterações das mini-pautas do professor
export const filtroAuditoriaProfessor = z.object({
  turma: uuid.optional(), disciplina: uuid.optional(),
  pagina: z.coerce.number().int().min(1).default(1), limite: z.coerce.number().int().min(1).max(100).default(20),
});
export const filtroAuditoria = z.object({
  utilizador: uuid.optional(),
  // Turma: os registos da própria turma e das suas notas, matrículas e conselho de notas
  turma: uuid.optional(),
  entidade: z.enum(['nota', 'matricula', 'falta', 'aluno', 'utilizador', 'classe', 'turma', 'escola', 'ano_lectivo', 'plano_curricular', 'estagio',
    'conselho_notas', 'nota_cobranca']).optional(),
  de: data.optional(), ate: data.optional(),
  pagina: z.coerce.number().int().min(1).default(1), limite: z.coerce.number().int().min(1).max(100).default(20),
});
