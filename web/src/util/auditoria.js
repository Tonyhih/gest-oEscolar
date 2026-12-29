// Nomes dos registos da auditoria: na auditoria da escola (director) e na do administrador da plataforma.

/** Tipos que se podem filtrar na auditoria da escola. */
export const ENTIDADES = { nota: 'Notas', matricula: 'Matrículas', falta: 'Faltas', aluno: 'Alunos', utilizador: 'Utilizadores',
  turma: 'Turmas', classe: 'Classes', ano_lectivo: 'Anos lectivos', plano_curricular: 'Planos',
  conselho_notas: 'Conselho de notas', nota_cobranca: 'Notas de cobrança' };

/** Tipos da auditoria do administrador da plataforma. */
export const ENTIDADES_PLATAFORMA = { escola: 'Escolas', utilizador: 'Directores', nota_cobranca: 'Notas de cobrança', plataforma: 'Definições da plataforma',
  acesso_restrito: 'Acesso restrito' };

/** Nomes que não estão nas listas de filtros, mas aparecem nos registos. */
export const OUTRAS_ENTIDADES = { escola: 'Escola', plataforma: 'Plataforma' };
export const nomeEntidade = (e) => ENTIDADES[e] ?? ENTIDADES_PLATAFORMA[e] ?? OUTRAS_ENTIDADES[e] ?? e;

export const ACCOES = { corrigir_nota: 'Correcção de nota', lancar: 'Lançamento', lancar_director: 'Alteração pelo acesso mestre',
  lancar_exame_director: 'Exame pelo acesso mestre', lancar_exame: 'Lançamento de exame',
  lancar_conselho: 'Alteração no conselho de notas', lancar_exame_conselho: 'Exame alterado no conselho de notas',
  libertar_mestre: 'Acesso do director de turma libertado', retirar_mestre: 'Acesso do director de turma retirado', lancar_descritivas_director: 'Descritiva pelo acesso mestre',
  exportar_credenciais: 'Lista de acessos (PDF)', repor_palavra_passe: 'Nova palavra-passe', primeira_entrada: 'Primeira entrada', mudar_director: 'Mudança de director',
  utilizador_portal: 'Utilizador do portal (sem telemóvel)',
  redefinir_palavra_passe_director: 'Palavra-passe do director redefinida', publicar: 'Publicação', criar: 'Criação', anular: 'Anulação',
  mudar_turma: 'Mudança de turma', desistir: 'Desistência', abrir: 'Abertura', fechar: 'Fecho', reabrir: 'Reabertura', votar: 'Votos',
  exportar_relatorio_conselho: 'Relatório do conselho', justificar: 'Justificação', exportar_pauta: 'Exportação de pauta', marcar: 'Registo de faltas',
  // Administração da plataforma
  criar_director: 'Conta do director criada', estado_activo: 'Escola activada', estado_inactivo: 'Escola desactivada',
  actualizar_nome: 'Nome da escola', actualizar_local: 'Local da escola', actualizar_definicoes: 'Definições da plataforma',
  preco_aluno_plataforma: 'Preço por aluno da plataforma', definir_preco_aluno: 'Preço por aluno da escola',
  emitir_nota_cobranca: 'Nota de cobrança gerada', nota_cobranca_paga: 'Nota de cobrança paga', nota_cobranca_por_pagar: 'Nota de cobrança por pagar',
  ligar_facturacao: 'Facturação electrónica ligada', desligar_facturacao: 'Facturação electrónica desligada',
  gravar_dados_fiscais: 'Dados fiscais', criar_estabelecimento: 'Estabelecimento criado', actualizar_estabelecimento: 'Estabelecimento alterado',
  gravar_iva_rubricas: 'IVA das rubricas', guardar_chave_fiscal: 'Chave da AGT guardada', registar_serie_fiscal: 'Série de facturação registada', emitir_factura_recibo: 'Factura-recibo emitida', emitir_nota_credito: 'Nota de crédito emitida', substituir_factura: 'Factura emitida no lugar de uma rejeitada', imprimir_factura: 'Factura impressa', pagamento_por_facturar: 'Pagamento sem factura',
  abrir_acesso_restrito: 'Acesso restrito aberto', acesso_restrito_recusado: 'Acesso restrito recusado (palavra-passe errada)' };

/** Resumo curto de antes/depois. */
export const resumir = (o) => (o ? JSON.stringify(o).slice(0, 160) : '');
