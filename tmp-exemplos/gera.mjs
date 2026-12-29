import { recibo as antes } from '../api/src/pdf/documentos/recibo-antes.js';
import { recibo as depois } from '../api/src/pdf/documentos/recibo.js';
const base = (itens) => ({ escola: { nome: 'Escola Fictícia', provincia: 'Huíla', municipio: 'Lubango', director: 'Ana Fictícia' },
  numeroTexto: '7/2026', data: '2026-12-29', metodo: 'multicaixa', referencia: null, anulado: false, pagador: 'Beto Fictício',
  registadoPor: 'Carla Fictícia', aluno: { nome: 'Dina Fictícia', numeroProcesso: '12', turma: '8.ª A' },
  valorTotal: itens.reduce((s, i) => s + i.valor + i.multa, 0), itens });
const casos = {
  '1-sem-multa': [{ descricao: 'Propina de Dezembro', valor: 1500, multa: 0 }],
  '2-varias-linhas-com-multa': [{ descricao: 'Propina de Outubro', valor: 18500, multa: 1850 }, { descricao: 'Propina de Novembro', valor: 18500, multa: 0 }, { descricao: 'Transporte de Novembro', valor: 12000, multa: 0 }],
  '3-milhoes': [{ descricao: 'Propina anual', valor: 12345678.9, multa: 1234567.89 }, { descricao: 'Visita de estudo ao Museu Regional da Huíla e à Fenda da Tundavala, com transporte', valor: 7500, multa: 0 }],
};
for (const [nome, itens] of Object.entries(casos)) for (const [q, f] of Object.entries({ antes, depois })) {
  const b = (await f(base(itens))).toString('base64');
  console.log(`@@INI ${nome}-${q}`);
  for (let i = 0; i < b.length; i += 2000) console.log(`@@ ${b.slice(i, i + 2000)}`);
  console.log('@@FIM');
}
