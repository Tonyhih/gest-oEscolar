import { describe, it, expect, beforeAll } from 'vitest';
import { criarContexto, A, B } from './contexto.js';

let ctx, dados;
beforeAll(async () => {
  ctx = await criarContexto();
  dados = (await ctx.como(A.director).get('/horario')).body;
}, 60000);

/** Um horário válido por construção: cada turma recebe as aulas nos primeiros lugares livres para a turma e o professor. */
function construir(turmas, sabado = false) {
  const ocupado = new Set();
  const hora = (t, l) => (l >= 30 ? 'manha' : t.turno) + l;
  return turmas.map((t, indice) => {
    const falta = new Map(t.disciplinas.filter((d) => d.professor && d.carga).map((d) => [d, d.carga]));
    const lugares = new Map([...falta.keys()].map((d) => [d, []]));
    const total = [...falta.values()].reduce((a, b) => a + b, 0);
    // No seed, a 7.ª A e a 9.ª A dividem os mesmos dois professores: só cabem com dias de tamanhos diferentes
    if (total !== 20) throw new Error('o seed mudou: rever a divisão dos dias');
    const divisao = sabado && t.turno === 'manha' ? [6, 5, 3, 2, 2, 2] : [6, 6, 4, 2, 2];
    const porDia = indice % 2 ? divisao : [...divisao].reverse();
    const vagas = porDia.flatMap((n, dia) => Array.from({ length: n }, (_, h) => ({ l: dia * 6 + h, ultima: h === n - 1, dia })));
    const por = (i) => {
      if (i === vagas.length) return true;
      const { l, ultima, dia } = vagas[i];
      for (const [d, n] of [...falta].sort((a, b) => b[1] - a[1])) {
        const k = `${d.professor}:${hora(t, l)}`;
        if (!n || ocupado.has(k) || (ultima && d.fimDoDia === 'nunca') || lugares.get(d).filter((x) => Math.floor(x / 6) === dia).length === 2) continue;
        falta.set(d, n - 1); ocupado.add(k); lugares.get(d).push(l);
        if (por(i + 1)) return true;
        falta.set(d, n); ocupado.delete(k); lugares.get(d).pop();
      }
      return false;
    };
    if (!por(0)) throw new Error(`sem horário para ${t.designacao}`);
    return { turma: t.id, disciplinas: [...lugares].map(([d, l]) => ({ disciplina: d.id, lugares: l })) };
  });
}
const corpo = (extra = {}) => ({ anoLectivo: dados.anoLectivo.id, aulasAoSabado: false, indisponibilidades: [], horarios: construir(dados.turmas), ...extra });

describe('Horário automático (RF119)', { timeout: 60000 }, () => {
  it('devolve as turmas do ano com a carga, o professor e a regra de cada disciplina', async () => {
    const mat = dados.turmas.flatMap((t) => t.disciplinas).find((d) => d.nome === 'Matemática' && d.professor);
    expect(mat).toMatchObject({ fimDoDia: 'nunca', extremos: false, sigla: expect.any(String), carga: expect.any(Number) });
    expect(dados.professores[0]).toEqual({ id: expect.any(String), nome: expect.any(String), indisponivel: [] });
    const comDirector = await ctx.um(`SELECT t.id, u.nome FROM turmas t JOIN professores p ON p.id = t.director_turma_id JOIN utilizadores u ON u.id = p.utilizador_id
      WHERE t.id = ANY($1::uuid[]) LIMIT 1`, [dados.turmas.map((t) => t.id)]);
    expect(dados.turmas.find((t) => t.id === comDirector.id).directorTurma).toBe(comDirector.nome);
    expect(dados.turmas.some((t) => /Inicia/.test(t.designacao))).toBe(false);
  });

  it('grava e devolve o mesmo horário, com o registo na auditoria', async () => {
    const enviado = corpo();
    const r = await ctx.como(A.director).put('/horario').send(enviado);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.aulas).toBe(enviado.horarios.flatMap((h) => h.disciplinas).reduce((n, d) => n + d.lugares.length, 0));
    const lido = (await ctx.como(A.subAdministrativo).get('/horario')).body;
    const plano = (hs) => hs.flatMap((h) => h.disciplinas.flatMap((d) => d.lugares.map((l) => `${h.turma} ${d.disciplina} ${l}`))).sort();
    expect(plano(lido.horarios)).toEqual(plano(enviado.horarios));
    const reg = await ctx.um(`SELECT depois FROM auditoria WHERE accao = 'gravar_horario' ORDER BY criado_em DESC LIMIT 1`);
    expect(reg.depois.aulas).toBe(r.body.aulas);
  });

  it('gravar outra vez substitui, e guarda o sábado e os dias dos professores', async () => {
    const livre = dados.professores.find((p) => !dados.turmas.some((t) => t.disciplinas.some((d) => d.professor === p.id))) ?? null;
    const envio = corpo({ aulasAoSabado: true, horarios: construir(dados.turmas, true), indisponibilidades: livre ? [{ professor: livre.id, dias: [2, 5] }] : [] });
    expect((await ctx.como(A.subPedagogico).put('/horario').send(envio)).status).toBe(200);
    const lido = (await ctx.como(A.director).get('/horario')).body;
    expect(lido.aulasAoSabado).toBe(true);
    if (livre) expect(lido.professores.find((p) => p.id === livre.id).indisponivel).toEqual([2, 5]);
  });

  it('um horário que quebra uma regra é recusado e o gravado fica como estava', async () => {
    const antes = (await ctx.como(A.director).get('/horario')).body;
    const mau = corpo();
    mau.horarios[0].disciplinas[0].lugares.pop();
    const r = await ctx.como(A.director).put('/horario').send(mau);
    expect([r.status, r.body.codigo]).toEqual([422, 'REGRA']);
    expect((await ctx.como(A.director).get('/horario')).body).toEqual(antes);
  });

  it('uma aula mudada à mão que põe o professor em duas turmas à mesma hora é recusada (RF124)', async () => {
    const [a, b, professor] = dados.turmas.flatMap((x) => dados.turmas.filter((y) => y.id !== x.id && y.turno === x.turno).flatMap((y) => x.disciplinas
      .filter((d) => d.professor && d.carga && y.disciplinas.some((e) => e.professor === d.professor && e.carga)).map((d) => [x, y, d.professor])))[0];
    const envio = corpo();
    const das = (t) => envio.horarios.find((h) => h.turma === t.id).disciplinas
      .flatMap((d) => d.lugares.map((l, i) => ({ d, i, l, professor: t.disciplinas.find((x) => x.id === d.disciplina).professor })));
    const doOutro = das(b).filter((x) => x.professor === professor).map((x) => x.l);
    // Na primeira turma, troca-se uma aula do professor com a que está a uma hora em que ele tem aula na segunda
    const minha = das(a).find((x) => x.professor === professor);
    const outra = das(a).find((x) => x.professor !== professor && doOutro.includes(x.l) && x.l !== minha.l);
    expect(outra, 'o seed precisa de uma hora em que o professor só está na segunda turma').toBeDefined();
    [minha.d.lugares[minha.i], outra.d.lugares[outra.i]] = [outra.l, minha.l];
    const antes = (await ctx.como(A.director).get('/horario')).body.horarios;
    const r = await ctx.como(A.director).put('/horario').send(envio);
    expect([r.status, r.body.codigo]).toEqual([422, 'REGRA']);
    expect((await ctx.como(A.director).get('/horario')).body.horarios).toEqual(antes);
  });

  it('cada disciplina tem uma cor, a mesma em todas as turmas: azul Português, verde Matemática (RF125)', async () => {
    const cores = new Map();
    for (const t of dados.turmas) {
      expect(new Set(t.disciplinas.map((d) => d.cor.fundo)).size).toBe(t.disciplinas.length);
      for (const d of t.disciplinas) { expect(cores.get(d.nome) ?? d.cor).toEqual(d.cor); cores.set(d.nome, d.cor); }
    }
    expect([cores.get('Língua Portuguesa')?.fundo, cores.get('Matemática')?.fundo]).toEqual(['#1565c0', '#2e7d32']);
  });

  it('o PDF sai do horário gravado, de todas as turmas ou de um professor, e fica na auditoria', async () => {
    const pdf = (quem, query) => ctx.como(quem).get('/horario/pdf').query(query).buffer(true)
      .parse((res, cb) => { const p = []; res.on('data', (x) => p.push(x)); res.on('end', () => cb(null, Buffer.concat(p))); });
    const paginas = (b) => b.toString('latin1').match(/\/Type \/Page\b/g).length;
    const todas = await pdf(A.director, { vista: 'turmas' });
    expect([todas.status, todas.headers['content-type']]).toEqual([200, 'application/pdf']);
    expect(paginas(todas.body)).toBe(dados.turmas.length);
    const professor = dados.turmas[0].disciplinas.find((d) => d.professor).professor;
    const um = await pdf(A.subAdministrativo, { vista: 'professores', id: professor });
    expect([um.status, paginas(um.body)]).toEqual([200, 1]);
    const reg = await ctx.um(`SELECT depois FROM auditoria WHERE accao = 'exportar_horario' ORDER BY criado_em DESC LIMIT 1`);
    expect(reg.depois).toEqual({ vista: 'professores', folhas: 1 });
    expect((await ctx.como(B.director).get('/horario/pdf').query({ vista: 'professores', id: professor })).status).toBe(404);
    expect((await ctx.como(B.director).get('/horario/pdf').query({ vista: 'turmas' })).status).toBe(422);
    expect((await ctx.como(A.secretaria).get('/horario/pdf').query({ vista: 'turmas' })).status).toBe(403);
  });

  it('as turmas trancadas ficam gravadas; sem dizer nada, ficam como estavam (RF130)', async () => {
    const trancadas = async () => (await ctx.como(A.subPedagogico).get('/horario')).body.turmas.filter((t) => t.trancada).map((t) => t.id);
    const [uma, duas] = dados.turmas.map((t) => t.id);
    expect(await trancadas()).toEqual([]);
    const r = await ctx.como(A.director).put('/horario').send(corpo({ trancadas: [uma] }));
    expect([r.status, r.body.publicado]).toEqual([200, null]);
    expect(await trancadas()).toEqual([uma]);
    expect((await ctx.um(`SELECT depois FROM auditoria WHERE accao = 'gravar_horario' ORDER BY criado_em DESC LIMIT 1`)).depois.turmasTrancadas).toBe(1);
    await ctx.como(A.director).put('/horario').send(corpo()); // uma app antiga
    expect(await trancadas()).toEqual([uma]);
    await ctx.como(A.director).put('/horario').send(corpo({ trancadas: [duas] }));
    expect(await trancadas()).toEqual([duas]);
    const deOutra = (await ctx.um('SELECT t.id FROM turmas t WHERE t.escola_id <> (SELECT escola_id FROM turmas WHERE id = $1) LIMIT 1', [uma])).id;
    expect((await ctx.como(A.director).put('/horario').send(corpo({ trancadas: [deOutra] }))).status).toBe(422);
    await ctx.como(A.director).put('/horario').send(corpo({ trancadas: [] }));
    expect(await trancadas()).toEqual([]);
  });

  it('aceita pedidos de mais de 100 KB: uma escola com muitas turmas cabe num só', async () => {
    const r = await ctx.como(A.director).put('/horario').send({ ...corpo(), enchimento: 'x'.repeat(300 * 1024) });
    expect(r.status).toBe(200);
  });

  it('só o director e os subdirectores; cada escola vê e grava só o seu', async () => {
    for (const quem of [A.secretaria, A.adao, B.coordenador]) expect((await ctx.como(quem).get('/horario')).status).toBe(403);
    const r = await ctx.como(B.director).put('/horario').send(corpo());
    expect(r.status).toBe(404);
  });

  it('os espaços da escola: começam vazios, cada escola regista os seus e a API passa a exigi-los (RF132)', async () => {
    const pedir = (quem, espacos) => ctx.como(quem).put('/horario/espacos').send({ espacos });
    const ler = async (quem = A.director) => (await ctx.como(quem).get('/horario')).body;
    expect((await ler()).espacos).toEqual([]);
    const velho = corpo();
    await ctx.como(A.director).put('/horario').send(velho);
    const gravadas = (await ler()).horarios;

    // Um espaço com todas as disciplinas da turma: as turmas do mesmo turno passam a não caber ao mesmo tempo
    const todas = [...new Map(dados.turmas.flatMap((t) => t.disciplinas).map((d) => [d.id, d])).values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt'));
    const r = await pedir(A.subAdministrativo, [{ nome: ' Campo ', capacidade: 1, disciplinas: todas.map((d) => ({ id: d.id })) }]);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.espacos).toEqual([{ id: expect.any(String), nome: 'Campo', capacidade: 1, disciplinas: expect.any(Array) }]);
    expect(r.body.espacos[0].disciplinas).toHaveLength(todas.length);
    const lido = await ler();
    expect([lido.espacos, lido.horarios]).toEqual([r.body.espacos, gravadas]); // as aulas gravadas ficam como estavam
    for (const x of [await ctx.como(A.director).put('/horario').send(velho), await ctx.como(A.director).post('/horario/publicacao').send({ anoLectivo: dados.anoLectivo.id })]) {
      expect([x.status, x.body.mensagem]).toEqual([422, expect.stringMatching(/^Campo: .* ficam lá ao mesmo tempo .* só cabe 1 turma/)]);
    }
    expect((await ler()).horarios).toEqual(gravadas);

    // A lista nova substitui a antiga; com lugar para todas, volta a gravar-se
    const [d1, d2] = todas;
    const r2 = await pedir(A.subPedagogico, [{ nome: 'Campo', capacidade: 20, disciplinas: [{ id: d1.id }] }, { nome: 'Laboratório', capacidade: 20, disciplinas: [{ id: d2.id, tempos: 2 }] }]);
    expect(r2.body.espacos.map((e) => [e.nome, e.capacidade, e.disciplinas])).toEqual([['Campo', 20, [{ id: d1.id, nome: d1.nome, tempos: null }]], ['Laboratório', 20, [{ id: d2.id, nome: d2.nome, tempos: 2 }]]]);
    expect((await ctx.como(A.director).put('/horario').send(velho)).status).toBe(200);
    const reg = await ctx.um(`SELECT antes, depois FROM auditoria WHERE accao = 'gravar_espacos_horario' ORDER BY criado_em DESC LIMIT 1`);
    expect(reg.antes.espacos.map((e) => [e.nome, e.turmas, e.disciplinas.length])).toEqual([['Campo', 1, todas.length]]);
    expect(reg.depois.espacos[1]).toEqual({ nome: 'Laboratório', turmas: 20, disciplinas: [{ disciplina: d2.nome, tempos: 2 }] });

    // O que se recusa, sem mudar o que lá está
    const so = (extra) => [{ nome: 'X', capacidade: 1, disciplinas: [], ...extra }];
    for (const [espacos, estado, mensagem] of [
      [[...so({ nome: 'Campo' }), ...so({ nome: 'CAMPO ' })], 422, /dois espaços com o nome CAMPO/],
      [[...so({ disciplinas: [{ id: d1.id }] }), ...so({ nome: 'Y', disciplinas: [{ id: d1.id }] })], 422, /está em dois espaços/],
      [so({ disciplinas: [{ id: dados.anoLectivo.id }] }), 404, /Disciplina/],
      [so({ capacidade: 0 }), 400, /./], [so({ nome: '  ' }), 400, /./], [so({ disciplinas: [{ id: d1.id, tempos: 0 }] }), 400, /./],
    ]) {
      const x = await pedir(A.director, espacos);
      expect([x.status, x.body.mensagem]).toEqual([estado, expect.stringMatching(mensagem)]);
    }
    expect((await ler()).espacos).toEqual(r2.body.espacos);

    // Cada escola só vê e muda os seus
    expect((await ler(B.director)).espacos).toEqual([]);
    expect((await pedir(B.director, so({ disciplinas: [{ id: d1.id }] }))).status).toBe(404);
    expect((await pedir(B.director, so())).status).toBe(200);
    expect((await ler()).espacos).toEqual(r2.body.espacos);
    await pedir(B.director, []);
    expect((await pedir(A.director, [])).body).toEqual({ espacos: [] });
    expect(Number((await ctx.um('SELECT count(*) AS n FROM espacos_disciplinas')).n)).toBe(0);
  });

  it('as regras das disciplinas: vêm preenchidas, cada escola muda as suas e a API passa a exigi-las (RF131)', async () => {
    const pedir = (quem, disciplinas) => ctx.como(quem).put('/horario/regras-disciplinas').send({ disciplinas });
    const ler = async (quem = A.director) => new Map((await ctx.como(quem).get('/horario')).body.turmas.flatMap((t) => t.disciplinas).map((d) => [d.nome, d]));
    const antes = await ler();
    const [mat, lp] = [antes.get('Matemática'), antes.get('Língua Portuguesa')];
    expect([mat.fimDoDia, mat.fimDeOrigem, lp.fimDoDia, lp.fimDeOrigem]).toEqual(['nunca', 'nunca', 'livre', 'livre']);
    expect([...antes.values()].every((d) => d.fimDoDia === d.fimDeOrigem && !('horario_fim' in d))).toBe(true);
    const velho = corpo();
    await ctx.como(A.director).put('/horario').send(velho);
    const gravadas = (await ctx.como(A.director).get('/horario')).body.horarios;

    // Uma disciplina que acaba um dia no horário gravado deixa de poder: já não se grava nem se publica, mas não se perde
    const segunda = gravadas[0].disciplinas.flatMap((d) => d.lugares.filter((l) => l < 6).map((l) => ({ id: d.disciplina, l })));
    const { id: ultima } = segunda.sort((x, y) => y.l - x.l)[0];
    expect((await pedir(A.subAdministrativo, [{ id: ultima, fimDoDia: 'nunca' }])).status).toBe(200);
    for (const r of [await ctx.como(A.director).put('/horario').send(velho), await ctx.como(A.director).post('/horario/publicacao').send({ anoLectivo: dados.anoLectivo.id })]) {
      expect([r.status, r.body.mensagem]).toEqual([422, expect.stringMatching(/não pode ficar no último tempo/)]);
    }
    expect((await ctx.como(A.director).get('/horario')).body.horarios).toEqual(gravadas);
    await pedir(A.director, [{ id: ultima, fimDoDia: antes.values().find((d) => d.id === ultima).fimDeOrigem }]);

    // Trocam-se as duas: a Matemática pode acabar o dia, a Língua Portuguesa nunca
    const r = await pedir(A.subPedagogico, [{ id: mat.id, fimDoDia: 'livre' }, { id: lp.id, fimDoDia: 'nunca' }]);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(new Map(r.body.disciplinas.map((d) => [d.id, d.fimDoDia]))).toEqual(new Map([[mat.id, 'livre'], [lp.id, 'nunca']]));
    const lido = (await ctx.como(A.director).get('/horario')).body;
    expect(lido.horarios).toEqual(gravadas); // as aulas gravadas ficam como estavam
    const depois = await ler();
    expect([depois.get('Matemática').fimDoDia, depois.get('Matemática').fimDeOrigem, depois.get('Língua Portuguesa').fimDoDia]).toEqual(['livre', 'nunca', 'nunca']);
    const reg = await ctx.um(`SELECT antes, depois FROM auditoria WHERE accao = 'gravar_regras_horario' ORDER BY criado_em DESC LIMIT 1`);
    expect(reg.antes.disciplinas).toEqual([{ disciplina: 'Língua Portuguesa', fimDoDia: 'livre' }, { disciplina: 'Matemática', fimDoDia: 'nunca' }]);
    expect(reg.depois.disciplinas).toEqual([{ disciplina: 'Língua Portuguesa', fimDoDia: 'nunca' }, { disciplina: 'Matemática', fimDoDia: 'livre' }]);

    // Um horário feito com as regras novas grava-se, com a Língua Portuguesa fora do fim do dia
    const novo = corpo({ horarios: construir(lido.turmas) });
    const r2 = await ctx.como(A.director).put('/horario').send(novo);
    expect(r2.status, JSON.stringify(r2.body)).toBe(200);

    // Repor a regra de origem apaga a escolha; na auditoria ficam só as que mudaram
    await pedir(A.director, [{ id: mat.id, fimDoDia: 'nunca' }, { id: lp.id, fimDoDia: 'livre' }]);
    expect(Number((await ctx.um('SELECT count(*) AS n FROM disciplinas WHERE horario_fim IS NOT NULL')).n)).toBe(0);
    expect((await pedir(A.director, [{ id: mat.id, fimDoDia: 'nunca' }, { id: lp.id, fimDoDia: 'evitar' }])).status).toBe(200);
    expect((await ctx.um(`SELECT depois FROM auditoria WHERE accao = 'gravar_regras_horario' ORDER BY criado_em DESC LIMIT 1`)).depois.disciplinas)
      .toEqual([{ disciplina: 'Língua Portuguesa', fimDoDia: 'evitar' }]);
    await pedir(A.director, [{ id: lp.id, fimDoDia: 'livre' }]);

    // Só a direcção, só as disciplinas da própria escola, só as três escolhas e sem repetir
    expect((await pedir(A.secretaria, [{ id: mat.id, fimDoDia: 'livre' }])).status).toBe(403);
    expect((await pedir(B.director, [{ id: mat.id, fimDoDia: 'livre' }])).status).toBe(404);
    expect((await pedir(A.director, [{ id: mat.id, fimDoDia: 'sempre' }])).status).toBe(400);
    expect((await pedir(A.director, [{ id: mat.id, fimDoDia: 'livre' }, { id: mat.id, fimDoDia: 'nunca' }])).status).toBe(422);
    expect((await ler()).get('Matemática').fimDoDia).toBe('nunca');
  });

  it('as horas dos tempos: vêm sugeridas, a escola muda as suas e elas aparecem no horário publicado (RF121)', async () => {
    const lido = (await ctx.como(A.director).get('/horario')).body;
    expect([lido.horasSugeridas, lido.horas.manha.inicio]).toEqual([true, '07:30']);
    const novas = { ...lido.horas, manha: { ...lido.horas.manha, inicio: '07:00' } };
    await ctx.como(A.director).put('/horario').send(corpo());
    await ctx.como(A.director).post('/horario/publicacao').send({ anoLectivo: dados.anoLectivo.id });
    const r = await ctx.como(A.subPedagogico).put('/horario/horas').send(novas);
    expect([r.status, r.body]).toEqual([200, { horas: novas, horasSugeridas: false }]);
    expect((await ctx.como(A.director).get('/horario')).body).toMatchObject({ horas: novas, horasSugeridas: false });
    const manha = (await ctx.como(A.adao).get('/professores/eu/horario')).body.horario.blocos.find((b) => b.turno === 'Manhã');
    expect(manha.horas[0]).toBe('7h00–7h45');
    expect((await ctx.um(`SELECT depois FROM auditoria WHERE accao = 'gravar_horas_tempos'`)).depois.manha.inicio).toBe('07:00');

    const sobrepostas = { ...novas, tarde: { ...novas.tarde, inicio: '10:00' } };
    expect((await ctx.como(A.director).put('/horario/horas').send(sobrepostas)).status).toBe(422);
    expect((await ctx.como(A.director).put('/horario/horas').send({ ...novas, manha: { ...novas.manha, inicio: '7h' } })).status).toBe(400);
    expect((await ctx.como(A.secretaria).put('/horario/horas').send(novas)).status).toBe(403);
    expect((await ctx.como(B.director).get('/horario')).body.horasSugeridas).toBe(true);
    await ctx.como(A.director).delete(`/horario/publicacao?anoLectivo=${dados.anoLectivo.id}`);
  });

  it('só se vê o que a escola publica; mudar e gravar depois não altera o publicado', async () => {
    const anoLectivo = dados.anoLectivo.id;
    const doAdao = async () => (await ctx.como(A.adao).get('/professores/eu/horario')).body.horario;
    const publicado = async () => (await ctx.como(A.director).get('/horario')).body.publicado;
    await ctx.como(A.director).put('/horario').send(corpo());
    expect([await publicado(), await doAdao()]).toEqual([null, null]);
    expect((await ctx.como(B.director).post('/horario/publicacao').send({ anoLectivo })).status).toBe(404);
    const r = await ctx.como(A.director).post('/horario/publicacao').send({ anoLectivo });
    expect([r.status, r.body]).toEqual([200, { em: expect.any(String), actual: true }]);
    const antes = await doAdao();
    expect(antes.blocos.length).toBeGreaterThan(0);

    // Outro horário gravado (com sábado): o professor continua a ver o publicado, e a página avisa a direcção
    await ctx.como(A.director).put('/horario').send(corpo({ aulasAoSabado: true, horarios: construir(dados.turmas, true) }));
    expect((await publicado()).actual).toBe(false);
    expect(await doAdao()).toEqual(antes);
    await ctx.como(A.director).post('/horario/publicacao').send({ anoLectivo });
    expect(await doAdao()).not.toEqual(antes);

    expect((await ctx.como(A.director).delete(`/horario/publicacao?anoLectivo=${anoLectivo}`)).status).toBe(204);
    expect([await publicado(), await doAdao()]).toEqual([null, null]);
    expect((await ctx.como(A.director).delete(`/horario/publicacao?anoLectivo=${anoLectivo}`)).status).toBe(404);
  });

  it('o espaço de cada aula vê-se depois de publicar, e mudar os espaços não altera o publicado (RF132)', async () => {
    const anoLectivo = dados.anoLectivo.id;
    const registar = async (espacos) => expect((await ctx.como(A.director).put('/horario/espacos').send({ espacos })).status).toBe(200);
    const publicar = async () => expect((await ctx.como(A.director).post('/horario/publicacao').send({ anoLectivo })).body).toEqual({ em: expect.any(String), actual: true });
    const actual = async () => (await ctx.como(A.director).get('/horario')).body.publicado.actual;
    const doAdao = async () => (await ctx.como(A.adao).get('/professores/eu/horario')).body.horario.blocos.flatMap((b) => b.linhas.flat()).filter(Boolean);
    const onde = async () => [...new Set((await doAdao()).map((c) => c.espaco ?? null))];
    await ctx.como(A.director).put('/horario').send(corpo());
    await publicar();
    expect([await actual(), await onde()]).toEqual([true, [null]]);

    const nomes = [...new Set((await doAdao()).map((c) => c.linha2))];
    const ids = [...new Set(dados.turmas.flatMap((t) => t.disciplinas).filter((d) => nomes.includes(d.nome)).map((d) => d.id))];
    const espaco = (nome, extra = {}) => [{ nome, capacidade: 20, disciplinas: ids.map((id) => ({ id, ...extra })) }];
    await registar(espaco('Campo'));
    expect([await actual(), await onde()]).toEqual([false, [null]]); // registar não chega: falta publicar
    await publicar();
    expect([await actual(), await onde()]).toEqual([true, ['Campo']]);

    // Só as turmas que lá cabem mudaram: quem vê o horário não nota, e não é preciso publicar outra vez
    await registar(espaco('Campo').map((e) => ({ ...e, capacidade: 19 })));
    expect(await actual()).toBe(true);
    await registar(espaco('Quadra', { tempos: 1 }));
    expect([await actual(), await onde()]).toEqual([false, ['Campo']]);
    const pdf = await ctx.como(A.director).get(`/horario/pdf?vista=professores`).buffer(true);
    expect([pdf.status, pdf.headers['content-type']]).toEqual([200, expect.stringContaining('application/pdf')]);
    await publicar();
    expect((await onde()).sort()).toEqual(['Quadra', null].sort());

    await registar([]);
    await publicar();
    expect(await onde()).toEqual([null]);
    await ctx.como(A.director).delete(`/horario/publicacao?anoLectivo=${anoLectivo}`);
  });

  it('cada professor vê o seu horário, e o aluno e o encarregado o da turma (RF120)', async () => {
    await ctx.como(A.director).put('/horario').send(corpo());
    await ctx.como(A.director).post('/horario/publicacao').send({ anoLectivo: dados.anoLectivo.id });
    const conta = (h) => h.blocos.flatMap((b) => b.linhas.flat()).filter(Boolean).length;
    const eu = (await ctx.como(A.adao).get('/professores/eu/horario')).body;
    const { n } = await ctx.um(`SELECT count(*)::int AS n FROM aulas a JOIN professores p ON p.id = a.professor_id
      JOIN utilizadores u ON u.id = p.utilizador_id WHERE u.email = $1`, [A.adao]);
    expect([eu.anoLectivo, conta(eu.horario)]).toEqual([dados.anoLectivo.designacao, n]);

    // Um encarregado com um educando numa turma com horário
    const m = await ctx.um(`SELECT m.aluno_id, m.turma_id, ae.encarregado_id FROM matriculas m JOIN aluno_encarregados ae ON ae.aluno_id = m.aluno_id
      WHERE m.estado = 'activa' AND m.turma_id = ANY($1::uuid[]) LIMIT 1`, [dados.turmas.map((t) => t.id)]);
    const email = 'encarregado.horario@lda101.test';
    const acesso = await ctx.como(A.secretaria).post(`/encarregados/${m.encarregado_id}/acesso-portal`).send({ email });
    expect(acesso.status, JSON.stringify(acesso.body)).toBe(201);
    const token = await ctx.token(email, acesso.body.palavraPasseProvisoria);
    const troca = await ctx.anonimo().post('/api/v1/auth/palavra-passe').set('Authorization', `Bearer ${token}`)
      .send({ actual: acesso.body.palavraPasseProvisoria, nova: 'PortalNovo#1' });
    ctx.guardarToken(email, troca.body.token);
    const r = await ctx.como(email).get(`/portal/alunos/${m.aluno_id}/horario`);
    expect(r.status).toBe(200);
    const turma = dados.turmas.find((t) => t.id === m.turma_id);
    expect(conta(r.body.horario)).toBe(turma.disciplinas.reduce((s, d) => s + (d.professor ? d.carga : 0), 0));
    expect(r.body.horario.blocos[0].linhas[0][0]).toEqual({ linha1: expect.any(String), linha2: expect.any(String), curto: expect.any(String),
      cor: { fundo: expect.stringMatching(/^#/), texto: expect.stringMatching(/^#/) } });
    // A cor é a mesma que a direcção vê (RF125)
    const primeira = r.body.horario.blocos[0].linhas[0][0];
    expect(primeira.cor).toEqual(turma.disciplinas.find((d) => d.nome === primeira.linha1).cor);
    // Com um espaço registado e o horário publicado de novo, a aula diz onde é (RF132)
    const mesma = dados.turmas.flatMap((t) => t.disciplinas).filter((d) => d.nome === primeira.linha1).map((d) => d.id);
    await ctx.como(A.director).put('/horario/espacos').send({ espacos: [{ nome: 'Laboratório', capacidade: 20, disciplinas: [...new Set(mesma)].map((id) => ({ id })) }] });
    await ctx.como(A.director).post('/horario/publicacao').send({ anoLectivo: dados.anoLectivo.id });
    const celulas = (await ctx.como(email).get(`/portal/alunos/${m.aluno_id}/horario`)).body.horario.blocos.flatMap((b) => b.linhas.flat()).filter(Boolean);
    expect(celulas.every((c) => c.espaco === (c.linha1 === primeira.linha1 ? 'Laboratório' : undefined))).toBe(true);
    await ctx.como(A.director).put('/horario/espacos').send({ espacos: [] });
    const outro = await ctx.um(`SELECT id FROM alunos WHERE id NOT IN (SELECT aluno_id FROM aluno_encarregados WHERE encarregado_id = $1) LIMIT 1`, [m.encarregado_id]);
    expect((await ctx.como(email).get(`/portal/alunos/${outro.id}/horario`)).status).toBe(404);
    expect((await ctx.como(A.adao).get(`/portal/alunos/${m.aluno_id}/horario`)).status).toBe(403);
    expect((await ctx.como(B.rui).get('/professores/eu/horario')).body.horario).toBeNull();
  });

  it('quem tem duas fichas com o mesmo nome vê as aulas das duas em cada conta, só na sua escola (RF120)', async () => {
    const ver = async (email) => (await ctx.como(email).get('/professores/eu/horario')).body;
    const celulas = (r) => (r.horario?.blocos ?? []).flatMap((b) => b.linhas.flatMap((l, t) => l.flatMap((c, d) => (c ? [`${b.turno} ${d} ${t} ${c.linha1} ${c.linha2}`] : [])))).sort();
    const mudarNome = (email, nome) => ctx.todos('UPDATE utilizadores SET nome = $2 WHERE lower(email) = $1 RETURNING id', [email, nome]);
    const contas = [A.adao, A.lurdes, B.rui];
    const nomes = await Promise.all(contas.map((e) => ctx.um('SELECT nome FROM utilizadores WHERE lower(email) = $1', [e])));
    const aulas = () => ctx.um('SELECT md5(string_agg(a::text, chr(10) ORDER BY a::text)) AS m FROM aulas a');

    // As turmas, as disciplinas e o que cada conta pode fazer: não mudam por haver outra ficha com o mesmo nome
    const resto = () => Promise.all([A.adao, A.lurdes].map(async (e) => {
      const { turmas, totais } = (await ctx.como(e).get('/professores/eu')).body;
      return { totais, turmas: turmas.map((t) => [t.id, t.ehDirectorTurma, t.disciplinas.map((d) => d.id).sort()]).sort() };
    }));

    // Duas fichas que nunca dão aulas à mesma hora, como a API exige: uma nos dois primeiros dias, a outra nos seguintes
    await ctx.como(A.director).put('/horario').send(corpo());
    expect((await ctx.como(A.director).post('/horario/publicacao').send({ anoLectivo: dados.anoLectivo.id })).status).toBe(200);
    const fichas = await Promise.all([A.adao, A.lurdes].map((e) => ctx.um('SELECT p.id FROM professores p JOIN utilizadores u ON u.id = p.utilizador_id WHERE lower(u.email) = $1', [e])));
    await ctx.todos(`UPDATE horarios_publicados h SET aulas = (SELECT jsonb_agg(x) FROM jsonb_array_elements(h.aulas) x
      WHERE NOT (x->>'professor_id' = $1 AND (x->>'dia')::int > 2) AND NOT (x->>'professor_id' = $2 AND (x->>'dia')::int <= 2))
      WHERE ano_lectivo_id = $3 RETURNING ano_lectivo_id`, [fichas[0].id, fichas[1].id, dados.anoLectivo.id]);
    const antes = await aulas();
    const contasAntes = await resto();
    expect(contasAntes[0]).not.toEqual(contasAntes[1]);
    const [adao, lurdes] = [celulas(await ver(A.adao)), celulas(await ver(A.lurdes))];
    expect(Math.min(adao.length, lurdes.length)).toBeGreaterThan(0);
    try {
      await mudarNome(A.lurdes, 'Ana  REPETIDA');
      await mudarNome(A.adao, 'ána repetida');
      await mudarNome(B.rui, 'Ana Repetida'); // o mesmo nome noutra escola
      const juntas = [...adao, ...lurdes].sort();
      const r = await ver(A.adao);
      expect(celulas(r)).toEqual(juntas);
      expect(await ver(A.lurdes)).toEqual(r);
      expect(Object.keys(r).sort()).toEqual(['anoLectivo', 'horario']);
      expect(Object.keys(r.horario).sort()).toEqual(['blocos', 'dias']);
      expect((await ver(B.rui)).horario).toBeNull();
      expect(await resto()).toEqual(contasAntes);

      // Uma ficha sem aulas suas mostra as da outra
      await ctx.todos(`UPDATE horarios_publicados h SET aulas = (SELECT jsonb_agg(x) FROM jsonb_array_elements(h.aulas) x WHERE x->>'professor_id' <> $1)
        WHERE ano_lectivo_id = $2 RETURNING ano_lectivo_id`, [fichas[1].id, dados.anoLectivo.id]);
      expect([celulas(await ver(A.lurdes)), celulas(await ver(A.adao))]).toEqual([adao, adao]);

      // Com nomes diferentes, cada um volta a ver só as suas
      await mudarNome(A.lurdes, 'Ana Repetida Dias');
      expect([celulas(await ver(A.lurdes)), celulas(await ver(A.adao))]).toEqual([[], adao]);

      // Sem horário publicado, ninguém vê nada
      await mudarNome(A.lurdes, 'Ana Repetida');
      await ctx.como(A.director).delete(`/horario/publicacao?anoLectivo=${dados.anoLectivo.id}`);
      expect([(await ver(A.adao)).horario, (await ver(A.lurdes)).horario]).toEqual([null, null]);
      expect(await aulas()).toEqual(antes);
    } finally {
      for (const [i, e] of contas.entries()) await mudarNome(e, nomes[i].nome);
    }
  });

  it('trocar o professor de uma disciplina não falha quando ele já tem aula a essa hora: a aula sai do horário', async () => {
    await ctx.como(A.director).put('/horario').send(corpo());
    const [aula] = await ctx.todos(`SELECT a.turma_id, a.disciplina_id, o.professor_id AS outro FROM aulas a JOIN aulas o
      ON o.turma_id <> a.turma_id AND o.professor_id <> a.professor_id AND o.ano_lectivo_id = a.ano_lectivo_id
      AND o.periodo = a.periodo AND o.dia = a.dia AND o.tempo = a.tempo LIMIT 1`);
    expect(aula, 'o seed precisa de duas turmas no mesmo turno').toBeDefined();
    const t = dados.turmas.find((x) => x.id === aula.turma_id);
    const lista = t.disciplinas.filter((d) => d.professor).map((d) => ({ disciplina: d.id, professor: d.id === aula.disciplina_id ? aula.outro : d.professor }));
    expect((await ctx.como(A.director).put(`/turmas/${t.id}/atribuicoes`).send(lista)).status).toBe(200);
    const n = await ctx.um('SELECT count(*)::int AS n FROM aulas WHERE turma_id = $1 AND disciplina_id = $2', [t.id, aula.disciplina_id]);
    expect(n.n).toBeLessThan(t.disciplinas.find((d) => d.id === aula.disciplina_id).carga);
    // Com aulas em falta, não se publica
    expect((await ctx.como(A.director).post('/horario/publicacao').send({ anoLectivo: dados.anoLectivo.id })).status).toBe(422);
  });

  it('mudar o turno da turma apaga-lhe as aulas', async () => {
    const t = dados.turmas.find((x) => x.disciplinas.some((d) => d.professor && d.carga));
    const r = await ctx.como(A.director).patch(`/turmas/${t.id}`).send({ turno: t.turno === 'tarde' ? 'manha' : 'tarde' });
    expect(r.status).toBe(200);
    expect((await ctx.um('SELECT count(*)::int AS n FROM aulas WHERE turma_id = $1', [t.id])).n).toBe(0);
  });

  it('uma disciplina que saiu do plano continua no PDF até se gerar de novo', async () => {
    const { disciplina_id: id } = await ctx.um('SELECT disciplina_id FROM aulas LIMIT 1');
    await ctx.todos('DELETE FROM plano_disciplinas WHERE disciplina_id = $1 RETURNING plano_id', [id]);
    expect((await ctx.como(A.director).get('/horario/pdf').query({ vista: 'turmas' })).status).toBe(200);
  });
});
