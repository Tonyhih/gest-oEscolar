import { RepositorioBase } from './RepositorioBase.js';
import { EstadoTrimestre } from '../dominio/avaliacao/EstadoTrimestre.js';

const SQL_RESULTADO = `
  SELECT v.matricula_id AS matricula, v.disciplina_id AS disciplina, v.mfd, v.exame, v.cf, v.nota_final,
         CASE WHEN v.nota_final IS NULL THEN NULL ELSE v.nota_final >= v.nota_minima_aprovacao END AS aprovado
  FROM v_resultados_disciplina v`;

// Colunas de notas que uma correcção pode alterar (o nome entra no SQL: só destes)
const COLUNAS_CORRIGIVEIS = new Set(['ac1', 'ac2', 'ac3', 'ac4', 'ac5', 'mac', 'npp', 'npt']);
const coluna = (campo) => {
  if (!COLUNAS_CORRIGIVEIS.has(campo)) throw new TypeError(`Coluna de nota inválida: ${campo}`);
  return campo;
};

/**
 * Leitura e escrita das notas, exames, avaliações descritivas e publicações (fase 2 da arquitectura-alvo).
 * As consultas filtram sempre pela turma; a RLS garante a escola. As escritas fazem-se numa
 * unidade de trabalho (emTransaccao), que é uma transacção da ligação do pedido.
 */
export class RepositorioNotas extends RepositorioBase {
  async estadoTrimestre(turma, trimestre) {
    const r = await this.um(`
      SELECT trimestre_aberto(t.ano_lectivo_id, t.numero, $2::uuid) AS aberto,
             EXISTS (SELECT 1 FROM publicacoes p WHERE p.turma_id = $2 AND p.trimestre = $3) AS publicado
      FROM trimestres t WHERE t.ano_lectivo_id = $1 AND t.numero = $3`, [turma.ano_lectivo_id, turma.id, trimestre],
    'notas.estado-trimestre');
    return new EstadoTrimestre(r ?? {});
  }

  /**
   * A grelha de uma disciplina num trimestre, com as MT dos três trimestres e os resultados finais.
   * Os resultados da turma calculam-se uma vez (CTE): ligados aluno a aluno à vista, o PostgreSQL
   * recalculava-a para cada aluno com a RLS ligada (teste de carga, docs/09). Fica preparada.
   */
  grelha(turma, disciplinaId, trimestre) {
    return this.todos(`
      WITH v AS MATERIALIZED (
        SELECT matricula_id, mfd, cf, nota_final, votos FROM v_resultados_disciplina WHERE turma_id = $1 AND disciplina_id = $2)
      SELECT n.id, m.id AS matricula,
             json_build_object('id', a.id, 'numeroProcesso', a.numero_processo, 'nome', a.nome) AS aluno,
             $3::int AS trimestre, json_build_array(n.ac1, n.ac2, n.ac3, n.ac4, n.ac5) AS ac,
             n.mac, n.npp, n.npt, n.mt, e.nota AS exame,
             -- Para o fim do ano: as MT dos três trimestres, a CAP (ou MFD) e a CF
             json_build_array(
               (SELECT x.mt FROM notas x WHERE x.matricula_id = m.id AND x.disciplina_id = $2 AND x.trimestre = 1),
               (SELECT x.mt FROM notas x WHERE x.matricula_id = m.id AND x.disciplina_id = $2 AND x.trimestre = 2),
               (SELECT x.mt FROM notas x WHERE x.matricula_id = m.id AND x.disciplina_id = $2 AND x.trimestre = 3)) AS mts,
             v.mfd AS cap, v.cf, v.nota_final, v.votos,
             -- Versão da linha para o conflito de versão (F0.10): ISO em UTC, ao milissegundo, igual no pg e no PGlite
             to_char(n.actualizado_em AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS actualizado_em
      FROM matriculas m
      JOIN alunos a ON a.id = m.aluno_id
      LEFT JOIN notas n ON n.matricula_id = m.id AND n.disciplina_id = $2 AND n.trimestre = $3
      LEFT JOIN exames e ON e.matricula_id = m.id AND e.disciplina_id = $2
      LEFT JOIN v ON v.matricula_id = m.id
      WHERE m.turma_id = $1 AND m.estado = 'activa'
      ORDER BY a.nome`, [turma.id, disciplinaId, trimestre], 'notas.grelha');
  }

  /** Quantas das matrículas indicadas são activas nesta turma. */
  async contarMatriculasActivas(turmaId, matriculas) {
    const r = await this.todos(
      `SELECT id FROM matriculas WHERE turma_id = $1 AND estado = 'activa' AND id = ANY($2::uuid[])`, [turmaId, matriculas]);
    return r.length;
  }

  resultados(turmaId, disciplinaId, matriculas) {
    return this.todos(`${SQL_RESULTADO} WHERE v.turma_id = $1 AND v.disciplina_id = $2 AND v.matricula_id = ANY($3::uuid[])`,
      [turmaId, disciplinaId, matriculas]);
  }

  resultado(matriculaId, disciplinaId) {
    return this.um(`${SQL_RESULTADO} WHERE v.matricula_id = $1 AND v.disciplina_id = $2`, [matriculaId, disciplinaId]);
  }

  /** As MT dos trimestres de uma matrícula numa disciplina, por ordem. */
  async mts(matriculaId, disciplinaId) {
    const r = await this.todos('SELECT mt FROM notas WHERE matricula_id = $1 AND disciplina_id = $2 ORDER BY trimestre',
      [matriculaId, disciplinaId]);
    return r.map((x) => x.mt);
  }

  nota(notaId) {
    return this.um('SELECT * FROM notas WHERE id = $1 AND escola_id = $2', [notaId, this.escolaId]);
  }

  async turmaDaMatricula(matriculaId) {
    return (await this.um('SELECT turma_id FROM matriculas WHERE id = $1', [matriculaId]))?.turma_id ?? null;
  }

  /** Iniciação: alunos activos sem avaliação descritiva no trimestre. */
  async descritivasEmFalta(turmaId, trimestre) {
    return (await this.um(`
      SELECT count(*)::int AS em_falta FROM matriculas m
      WHERE m.turma_id = $1 AND m.estado = 'activa'
        AND NOT EXISTS (SELECT 1 FROM avaliacoes_descritivas d WHERE d.matricula_id = m.id AND d.trimestre = $2)`,
    [turmaId, trimestre])).em_falta;
  }

  /** Notas sem MT: cada aluno activo tem de ter MT em todas as disciplinas do plano. */
  async notasEmFalta(turma, trimestre) {
    return (await this.um(`
      SELECT count(*)::int AS em_falta
      FROM matriculas m
      CROSS JOIN (SELECT pd.disciplina_id FROM planos_curriculares p JOIN plano_disciplinas pd ON pd.plano_id = p.id
                  WHERE p.classe_id = $3 AND p.curso_id IS NOT DISTINCT FROM $4) d
      LEFT JOIN notas n ON n.matricula_id = m.id AND n.disciplina_id = d.disciplina_id AND n.trimestre = $2
      WHERE m.turma_id = $1 AND m.estado = 'activa' AND n.mt IS NULL`,
    [turma.id, trimestre, turma.classe_id, turma.curso_id])).em_falta;
  }

  alunosDaTurma(turmaId) {
    return this.todos(`
      SELECT m.id AS matricula, json_build_object('id', a.id, 'numeroProcesso', a.numero_processo, 'nome', a.nome) AS aluno
      FROM matriculas m JOIN alunos a ON a.id = m.aluno_id
      WHERE m.turma_id = $1 AND m.estado = 'activa' ORDER BY a.nome`, [turmaId]);
  }

  mtsDoTrimestre(turmaId, trimestre) {
    return this.todos(`SELECT n.matricula_id, n.disciplina_id, n.mt FROM notas n
      WHERE n.trimestre = $2 AND n.matricula_id IN (SELECT id FROM matriculas WHERE turma_id = $1)`, [turmaId, trimestre]);
  }

  descritivasDoTrimestre(turmaId, trimestre) {
    return this.todos(`SELECT matricula_id, texto FROM avaliacoes_descritivas
      WHERE trimestre = $2 AND matricula_id IN (SELECT id FROM matriculas WHERE turma_id = $1)`, [turmaId, trimestre]);
  }

  /** Iniciação: as avaliações descritivas dos três trimestres, para a pauta final. */
  descritivasDoAno(turmaId) {
    return this.todos(`SELECT matricula_id, trimestre, texto FROM avaliacoes_descritivas
      WHERE matricula_id IN (SELECT id FROM matriculas WHERE turma_id = $1)`, [turmaId]);
  }

  resultadosFinais(turmaId) {
    return this.todos('SELECT matricula_id, disciplina_id, nota_final, votos FROM v_resultados_disciplina WHERE turma_id = $1',
      [turmaId]);
  }

  estagios(turmaId) {
    return this.todos(`SELECT matricula_id, nota, tfc_nota, curso_concluido FROM estagios
      WHERE matricula_id IN (SELECT id FROM matriculas WHERE turma_id = $1)`, [turmaId]);
  }

  /** Corre fn(unidade) numa transacção: tudo o que a unidade grava confirma ou desfaz-se junto. */
  emTransaccao(fn) {
    return this.transaccao((cliente, eventos) => fn(new UnidadeTrabalhoNotas(cliente, this.escolaId), eventos));
  }
}

/** As escritas das notas dentro de uma transacção (Unit of Work). `cliente` serve a auditoria e os avisos. */
export class UnidadeTrabalhoNotas {
  #c;
  #escolaId;

  constructor(cliente, escolaId) {
    this.#c = cliente;
    this.#escolaId = escolaId;
  }

  get cliente() { return this.#c; }

  /**
   * A grelha inteira numa só instrução (o teste de carga mostrou que 40 INSERT seguidos eram o maior custo).
   * MAC = média ponderada das AC lançadas (pesos da classe). Uma nota antiga, sem nenhuma AC, mantém o MAC
   * que tinha enquanto o professor não lançar avaliações contínuas nesse trimestre.
   */
  /**
   * Alguém que não é `utilizadorId` gravou notas desta grelha depois de `versao`? Compara ao milissegundo,
   * porque é com essa precisão que o actualizadoEm chega ao navegador.
   */
  async grelhaAlteradaPorOutro({ turmaId, disciplinaId, trimestre, versao, utilizadorId }) {
    const { rows: [r] } = await this.#c.query(`
      SELECT EXISTS (
        SELECT 1 FROM notas n JOIN matriculas m ON m.id = n.matricula_id
        WHERE m.turma_id = $1 AND n.disciplina_id = $2 AND n.trimestre = $3
          AND date_trunc('milliseconds', n.actualizado_em) > $4::timestamptz
          AND n.lancada_por IS DISTINCT FROM $5::uuid) AS alterada`, [turmaId, disciplinaId, trimestre, versao, utilizadorId]);
    return r.alterada;
  }

  /** As notas já gravadas destas matrículas (para a auditoria dizer o que mudou). */
  async notasGravadas({ disciplinaId, trimestre, matriculas }) {
    return (await this.#c.query(`SELECT matricula_id, ac1, ac2, ac3, ac4, ac5, npp, npt FROM notas
      WHERE disciplina_id = $1 AND trimestre = $2 AND matricula_id = ANY($3::uuid[])`, [disciplinaId, trimestre, matriculas])).rows;
  }

  async examesGravados(disciplinaId, matriculas) {
    return (await this.#c.query('SELECT matricula_id, nota FROM exames WHERE disciplina_id = $1 AND matricula_id = ANY($2::uuid[])',
      [disciplinaId, matriculas])).rows;
  }

  async gravarNotas({ disciplinaId, trimestre, pesosAc, lancadaPor, colunas }) {
    await this.#c.query(`
      INSERT INTO notas (escola_id, matricula_id, disciplina_id, trimestre, ac1, ac2, ac3, ac4, ac5, mac, npp, npt, lancada_por, ano)
      SELECT $1, x.matricula, $2, $3, x.ac1, x.ac2, x.ac3, x.ac4, x.ac5,
             mac_ponderada(ARRAY[x.ac1, x.ac2, x.ac3, x.ac4, x.ac5], $4::smallint[]), x.npp, x.npt, $5, m.ano
      FROM unnest($6::uuid[], $7::numeric[], $8::numeric[], $9::numeric[], $10::numeric[], $11::numeric[],
                  $12::numeric[], $13::numeric[]) AS x(matricula, ac1, ac2, ac3, ac4, ac5, npp, npt)
      -- O ano da matrícula escolhe a partição (migração 026); uma matrícula de outra escola não aparece (RLS)
      LEFT JOIN matriculas m ON m.id = x.matricula
      ON CONFLICT (matricula_id, disciplina_id, trimestre, ano)
      DO UPDATE SET ac1 = EXCLUDED.ac1, ac2 = EXCLUDED.ac2, ac3 = EXCLUDED.ac3, ac4 = EXCLUDED.ac4, ac5 = EXCLUDED.ac5,
                    mac = CASE WHEN num_nonnulls(EXCLUDED.ac1, EXCLUDED.ac2, EXCLUDED.ac3, EXCLUDED.ac4, EXCLUDED.ac5) = 0
                                AND num_nonnulls(notas.ac1, notas.ac2, notas.ac3, notas.ac4, notas.ac5) = 0
                               THEN notas.mac ELSE EXCLUDED.mac END,
                    npp = EXCLUDED.npp, npt = EXCLUDED.npt, lancada_por = EXCLUDED.lancada_por`,
    [this.#escolaId, disciplinaId, trimestre, pesosAc, lancadaPor, colunas.matriculas, ...colunas.ac, colunas.npp, colunas.npt]);
  }

  async gravarExames(disciplinaId, itens, lancadaPor) {
    for (const it of itens) {
      await this.#c.query(`
        INSERT INTO exames (escola_id, matricula_id, disciplina_id, nota, lancada_por) VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (matricula_id, disciplina_id) DO UPDATE SET nota = EXCLUDED.nota, lancada_por = EXCLUDED.lancada_por`,
      [this.#escolaId, it.matricula, disciplinaId, it.exame, lancadaPor]);
    }
  }

  async gravarDescritivas(trimestre, itens, autorId) {
    for (const it of itens) {
      await this.#c.query(`
        INSERT INTO avaliacoes_descritivas (escola_id, matricula_id, trimestre, texto, autor_id) VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (matricula_id, trimestre) DO UPDATE SET texto = EXCLUDED.texto, autor_id = EXCLUDED.autor_id`,
      [this.#escolaId, it.matricula, trimestre, it.texto, autorId]);
    }
  }

  async registarPublicacao(turmaId, trimestre, publicadoPor) {
    await this.#c.query('INSERT INTO publicacoes (escola_id, turma_id, trimestre, publicado_por) VALUES ($1, $2, $3, $4)',
      [this.#escolaId, turmaId, trimestre, publicadoPor]);
  }

  /** O exame a corrigir, bloqueado até ao fim da transacção. */
  async exameParaCorrigir(matriculaId, disciplinaId) {
    return (await this.#c.query('SELECT * FROM exames WHERE matricula_id = $1 AND disciplina_id = $2 FOR UPDATE',
      [matriculaId, disciplinaId])).rows[0] ?? null;
  }

  async corrigirExame(exameId, valor, por) {
    await this.#c.query('UPDATE exames SET nota = $2, lancada_por = $3 WHERE id = $1', [exameId, valor, por]);
  }

  /** Corrige uma avaliação contínua e recalcula o MAC com os pesos da classe. Devolve o MAC novo. */
  async corrigirAvaliacaoContinua(notaId, campo, valor, por, pesosAc) {
    const a = (await this.#c.query(`UPDATE notas SET ${coluna(campo)} = $2, lancada_por = $3 WHERE id = $1
      RETURNING ac1, ac2, ac3, ac4, ac5`, [notaId, valor, por])).rows[0];
    const m = await this.#c.query(`UPDATE notas SET mac = mac_ponderada(ARRAY[$2, $3, $4, $5, $6]::numeric[], $7::smallint[])
      WHERE id = $1 RETURNING mac`, [notaId, a.ac1, a.ac2, a.ac3, a.ac4, a.ac5, pesosAc]);
    return m.rows[0].mac;
  }

  async corrigirCampo(notaId, campo, valor, por) {
    await this.#c.query(`UPDATE notas SET ${coluna(campo)} = $2, lancada_por = $3 WHERE id = $1`, [notaId, valor, por]);
  }
}
