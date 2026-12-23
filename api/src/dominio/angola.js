// Províncias e municípios de Angola segundo a Lei n.º 14/24, de 5 de Setembro (Lei da Divisão
// Político-Administrativa): 21 províncias e 326 municípios. Os nomes seguem os títulos dos artigos da lei;
// as contagens por província conferem com o Quadro 9 dos Resultados Definitivos do RGPH-2024 (INE).
//
// Este ficheiro existe igual na API (api/src/dominio/angola.js) e na web (web/src/util/angola.js):
// um teste da API confirma que são iguais. Para mudar, mude os dois.

const LEI = {
  'Cabinda': ['Belize', 'Buco Zau', 'Cabinda', 'Cacongo', 'Liambo', 'Massabi', 'Miconje', 'Necuto', 'Ngoio', 'Tando Zinze'],
  'Zaire': ['Cuimba', 'Lufico', 'Luvo', 'Mbanza Kongo', 'Nzeto', 'Nóqui', 'Quindeje', 'Quêlo', 'Serra de Canda', 'Soyo', 'Tomboco'],
  'Uíge': ['Alto Zaza', 'Ambuíla', 'Bembe', 'Bungo', 'Cangola', 'Damba', 'Dange Quitexe', 'Lucunga', 'Maquela do Zombo', 'Massau', 'Milunga', 'Mucaba', 'Negage', 'Nova Esperança', 'Nsosso', 'Puri', 'Quimbele', 'Quipedro', 'Sacandica', 'Sanza Pombo', 'Songo', 'Uíge', 'Vista Alegre'],
  'Bengo': ['Ambriz', 'Barra do Dande', 'Bula Atumba', 'Dande', 'Muxaluando', 'Nambuangongo', 'Pango Aluquém', 'Panguíla', 'Piri', 'Quibaxe', 'Quicunzo', 'Úcua'],
  'Luanda': ['Belas', 'Cacuaco', 'Camama', 'Cazenga', 'Hoji ya Henda', 'Ingombota', 'Kilamba', 'Kilamba Kiaxi', 'Maianga', 'Mulenvos', 'Mussulo', 'Rangel', 'Samba', 'Sambizanga', 'Talatona', 'Viana'],
  'Icolo e Bengo': ['Bom Jesus', 'Cabiri', 'Cabo Ledo', 'Calumbo', 'Catete', 'Quiçama', 'Sequele'],
  'Cuanza-Norte': ['Aldeia Nova', 'Ambaca', 'Banga', 'Bolongongo', 'Caculo Cabaça', 'Cambambe', 'Cazengo', 'Cêrca', 'Golungo Alto', 'Lucala', 'Luinga', 'Massangano', 'Ngonguembo', 'Quiculungo', 'Samba Caju', 'Tango', 'Terreiro'],
  'Cuanza-Sul': ['Amboiva', 'Boa Entrada', 'Calulo', 'Cassongue', 'Conda', 'Condé', 'Ebo', 'Gabela', 'Gangula', 'Gungo', 'Lonhe', 'Munenga', 'Mussende', 'Pambangala', 'Porto Amboím', 'Quenha', 'Quibala', 'Quilenda', 'Quirimbo', 'Quissongo', 'Sanga', 'Seles', 'Sumbe', 'Waku Kungo'],
  'Malanje': ['Caculama', 'Cacuso', 'Cahombo', 'Calandula', 'Cambo Suinginge', 'Cambundi Catembo', 'Cangandala', 'Capunda', 'Cateco Cangola', 'Cuale', 'Kiwaba Nzoji', 'Kunda dya Baze', 'Luquembo', 'Malanje', 'Marimba', 'Massango', 'Mbanji ya Ngola', 'Milando', 'Muquixe', 'Ngola Luiji', 'Pungu a Ndongo', 'Quela', 'Quihuhu', 'Quirima', 'Quitapa', 'Quêssua', 'Xandel'],
  'Lunda-Norte': ['Cafunfo', 'Camaxilo', 'Cambulo', 'Canzar', 'Capenda Camulemba', 'Cassanje Calucala', 'Caungula', 'Chitato', 'Cuango', 'Cuilo', 'Dundo', 'Luangue', 'Lubalo', 'Lucapa', 'Luremo', 'Lóvua', 'Mussungue', 'Xá Cassau', 'Xá Muteba'],
  'Lunda-Sul': ['Alto Chicapa', 'Cacolo', 'Cassai-Sul', 'Cassengo', 'Cazage', 'Chiluage', 'Dala', 'Luma Cassai', 'Muangueji', 'Muconda', 'Muriege', 'Saurimo', 'Sombo', 'Xassengue'],
  'Moxico': ['Alto Cuito', 'Camanongue', 'Cangamba', 'Cangumbe', 'Chiúme', 'Lucusse', 'Luena', 'Lumbala Nguimbo', 'Lutembo', 'Lutuai', 'Léua', 'Ninda'],
  'Moxico Leste': ['Caianda', 'Cameia', 'Cazombo', 'Lago Dilolo', 'Luacano', 'Luau', 'Lóvua do Zambeze', 'Macondo', 'Nana Candundo'],
  'Bié': ['Andulo', 'Belo Horizonte', 'Calucinga', 'Camacupa', 'Cambândua', 'Catabola', 'Chicala', 'Chinguar', 'Chipeta', 'Chitembo', 'Cuemba', 'Cuito', 'Cunhinga', 'Luando', 'Lúbia', 'Mumbué', 'Nharêa', 'Ringoma', 'Umpulo'],
  'Huambo': ['Alto Hama', 'Bailundo', 'Bimbe', 'Cachiungo', 'Caála', 'Chicala Choloanga', 'Chilata', 'Chinjenje', 'Cuima', 'Ecunha', 'Galanga', 'Huambo', 'Londuimbali', 'Longonjo', 'Mungo', 'Sambo', 'Ucuma'],
  'Benguela': ['Babaera', 'Balombo', 'Baía Farta', 'Benguela', 'Biópio', 'Bocoio', 'Bolonguera', 'Caimbambo', 'Canhamela', 'Capupa', 'Catengue', 'Catumbela', 'Chicuma', 'Chila', 'Chindumbo', 'Chongorói', 'Cubal', 'Dombe Grande', 'Egito Praia', 'Ganda', 'Iambala', 'Lobito', 'Navegantes'],
  'Namibe': ['Bibala', 'Cacimbas', 'Camucuio', 'Iona', 'Lucira', 'Moçâmedes', 'Sacomar', 'Tômbwa', 'Virei'],
  'Huíla': ['Caconda', 'Cacula', 'Caluquembe', 'Capelongo', 'Capunda Cavilongo', 'Chibia', 'Chicomba', 'Chicungo', 'Chipindo', 'Chituto', 'Cuvango', 'Dongo', 'Galangue', 'Gambos', 'Hoque', 'Humpata', 'Jamba Mineira', 'Lubango', 'Matala', 'Palanca', 'Quilengues', 'Quipungo', 'Viti Vivali'],
  'Cunene': ['Cafima', 'Cahama', 'Chissuata', 'Chitado', 'Chiéde', 'Cuanhama', 'Curoca', 'Cuvelai', 'Humbe', 'Mupa', 'Namacunde', 'Naulila', 'Nehone', 'Ombadja'],
  'Cubango': ['Caiundo', 'Calai', 'Chinguanja', 'Cuangar', 'Cuchi', 'Cutato', 'Longa', 'Mavengue', 'Menongue', 'Nancova', 'Savate'],
  'Cuando': ['Cuito Cuanavale', 'Dima', 'Dirico', 'Luengue', 'Luiana', 'Mavinga', 'Mucusso', 'Rivungo', 'Xipundo'],
};

// Sigla de 3 letras de cada província, para o código das escolas (HLA-01, LDA-02…). Segue as abreviaturas
// já usadas em Angola (LDA, HBO, HLA…). Não se muda uma sigla depois de haver escolas com ela: os códigos e
// os n.º de processo dos alunos começam pelo código da escola.
const SIGLAS = {
  'Bengo': 'BGO', 'Benguela': 'BGL', 'Bié': 'BIE', 'Cabinda': 'CAB', 'Cuando': 'CDO', 'Cubango': 'CBG',
  'Cuanza-Norte': 'CNO', 'Cuanza-Sul': 'CSU', 'Cunene': 'CNN', 'Huambo': 'HBO', 'Huíla': 'HLA', 'Icolo e Bengo': 'ICB',
  'Luanda': 'LDA', 'Lunda-Norte': 'LNO', 'Lunda-Sul': 'LSU', 'Malanje': 'MLJ', 'Moxico': 'MXC', 'Moxico Leste': 'MXL',
  'Namibe': 'NMB', 'Uíge': 'UIG', 'Zaire': 'ZAI',
};

/** Chave para comparar nomes escritos de maneiras diferentes: sem acentos, minúsculas, só letras e números. */
export function chaveLocal(texto) {
  return String(texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

const ordem = (a, b) => a.localeCompare(b, 'pt');

/** Nomes das 21 províncias, por ordem alfabética. */
export const PROVINCIAS = Object.keys(LEI).sort(ordem);

/** Municípios de uma província (nome oficial), por ordem alfabética; [] se a província não existir. */
export function municipiosDe(provincia) {
  return [...(LEI[provincia] ?? [])].sort(ordem);
}

// Outras grafias que aparecem em dados antigos (nomes antigos das províncias e grafias anteriores à lei).
// «Cuando Cubango» não está aqui: deu duas províncias (Cubango e Cuando), decide-se pelo município.
const OUTRAS_PROVINCIAS = { kwanzanorte: 'Cuanza-Norte', kwanzasul: 'Cuanza-Sul', kuanzanorte: 'Cuanza-Norte', kuanzasul: 'Cuanza-Sul', malange: 'Malanje' };
const OUTROS_MUNICIPIOS = {
  tombua: 'Tômbwa', londuimbale: 'Londuimbali', kuvango: 'Cuvango', quilambaquiaxi: 'Kilamba Kiaxi', ekunha: 'Ecunha',
  katchiungo: 'Cachiungo', catchiungo: 'Cachiungo', tchindjenje: 'Chinjenje', tchicalatcholoanga: 'Chicala Choloanga',
  cundadiabaze: 'Kunda dya Baze', kundadiabaze: 'Kunda dya Baze', kiwabanzogi: 'Kiwaba Nzoji', caombo: 'Cahombo', malange: 'Malanje',
  gonguembo: 'Ngonguembo', quissama: 'Quiçama', kissama: 'Quiçama', mbanzacongo: 'Mbanza Kongo', namibe: 'Moçâmedes',
};

const PROVINCIA_POR_CHAVE = new Map(PROVINCIAS.map((p) => [chaveLocal(p), p]));
const MUNICIPIO_POR_CHAVE = new Map();
for (const [p, ms] of Object.entries(LEI)) for (const m of ms) MUNICIPIO_POR_CHAVE.set(chaveLocal(m), { provincia: p, municipio: m });

/** Sigla de 3 letras da província (nome oficial: «Huíla» → «HLA»); null se não for uma das 21. */
export function siglaDaProvincia(provincia) {
  return SIGLAS[provincia] ?? null;
}

/** A província e o município já estão gravados com os nomes oficiais (e o município é da província)? */
export function localNaLista(provincia, municipio) {
  return Boolean(LEI[provincia]?.includes(municipio));
}

/** Nome oficial da província escrita de qualquer maneira («HUILA» → «Huíla»); null se não for uma das 21. */
export function provinciaOficial(texto) {
  const k = chaveLocal(texto);
  return PROVINCIA_POR_CHAVE.get(k) ?? OUTRAS_PROVINCIAS[k] ?? null;
}

function municipioNoPais(texto) {
  const k = chaveLocal(texto);
  const certo = MUNICIPIO_POR_CHAVE.get(k);
  if (certo) return certo;
  const outro = OUTROS_MUNICIPIOS[k];
  return outro ? MUNICIPIO_POR_CHAVE.get(chaveLocal(outro)) : null;
}

/** Nome oficial do município dentro da província indicada («lubango», «Huíla» → «Lubango»); null se não for dela. */
export function municipioOficial(provincia, texto) {
  const m = municipioNoPais(texto);
  const p = provinciaOficial(provincia);
  return m && p && m.provincia === p ? m.municipio : null;
}

/**
 * Uniformiza um local gravado em texto livre, sem perder nada:
 * - província e município reconhecidos e da mesma província: os dois com o nome oficial;
 * - província reconhecida (o município não é dela ou não é reconhecido): só a província muda, o município fica;
 * - província não reconhecida (por exemplo «Cuando Cubango»), mas o município é reconhecido: a província do município;
 * - nada reconhecido, ou sem província: fica tudo como estava (não se inventa a província).
 * Devolve { provincia, municipio, completo }, em que completo diz se os dois estão na lista oficial.
 */
export function uniformizarLocal(provincia, municipio) {
  if (!chaveLocal(provincia)) return { provincia, municipio, completo: false };
  const p = provinciaOficial(provincia);
  const m = municipio ? municipioNoPais(municipio) : null;
  if (p && m && m.provincia === p) return { provincia: p, municipio: m.municipio, completo: true };
  if (p) return { provincia: p, municipio, completo: false };
  if (m) return { provincia: m.provincia, municipio: m.municipio, completo: true };
  return { provincia, municipio, completo: false };
}
