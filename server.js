const http = require('http');
const fs = require('fs');
const path = require('path');
const XLSX = require('xlsx');
const auto = require('./automacao');

const PORT = process.env.PORT || 3000;
const ARQ_JSON = path.join(process.env.DADOS_DIR || __dirname, 'dados.json');
const MAX_BODY = 80 * 1024 * 1024;

// Colunas fixas (informadas por você): D = chave, J = emissor (Saídas), O = destinatário (Entradas)
const COL_CHAVE = 'D', COL_EMISSOR = 'J', COL_DEST = 'O';
// Data e valor total: achados pelo cabeçalho; se não achar, usa A e Y
const FALLBACK_DATA = 'A', FALLBACK_VALOR = 'Y';

const idx = letra => [...letra].reduce((n, c) => n * 26 + (c.charCodeAt(0) - 64), 0) - 1;

function valorBR(txt) {
  let s = String(txt).replace(/R\$|\s/g, '');
  if (!s) return null;
  s = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s;
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

function lerPlanilha(buf) {
  const wb = XLSX.read(buf, { type: 'buffer' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const linhas = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' });

  const iChave = idx(COL_CHAVE), iEmi = idx(COL_EMISSOR), iDes = idx(COL_DEST);
  const iHead = linhas.findIndex(l => /chave de acesso/i.test(String(l[iChave] || '')));
  if (iHead < 0) throw new Error(`Cabeçalho "CHAVE DE ACESSO" não encontrado na coluna ${COL_CHAVE}.`);

  const cab = linhas[iHead].map(c => String(c).trim().toUpperCase());
  let iData = cab.findIndex(c => c.startsWith('DATA EMISS'));
  let iValor = cab.findIndex(c => /^VAL\w* TOTAL NOTA/.test(c));
  if (iData < 0) iData = idx(FALLBACK_DATA);
  if (iValor < 0) iValor = idx(FALLBACK_VALOR);

  const notas = [], emissores = [], destinatarios = [], avisos = [];
  const vistas = new Set();
  let duplicadas = 0;

  for (const l of linhas.slice(iHead + 1)) {
    const bruto = String(l[iChave] || '').trim();
    if (!bruto) continue; // linha de totais / vazia
    const chave = bruto.replace(/\D/g, '');
    if (chave.length !== 44) { avisos.push(`chave inválida ignorada: "${bruto}"`); continue; }
    if (vistas.has(chave)) { duplicadas++; continue; }
    vistas.add(chave);

    const m = String(l[iData] || '').match(/^\d{2}\/\d{2}\/\d{4}/);
    notas.push({
      chave,
      data: m ? m[0] : String(l[iData] || ''),
      valor: valorBR(l[iValor]),
    });
    emissores.push(String(l[iEmi] || '').trim());
    destinatarios.push(String(l[iDes] || '').trim());
  }
  if (duplicadas) avisos.push(`${duplicadas} chave(s) duplicada(s) ignorada(s)`);
  if (!notas.length) throw new Error('Nenhuma chave de acesso encontrada na planilha.');
  return { notas, emissores, destinatarios, avisos };
}

const tipoPeloNome = n => /sa[ií]da/i.test(n) ? 'saidas' : /entrada/i.test(n) ? 'entradas' : null;

function tipoPeloConteudo(l) {
  const j = new Set(l.emissores).size, o = new Set(l.destinatarios).size;
  if (j === 1 && o > 1) return 'saidas';
  if (o === 1 && j > 1) return 'entradas';
  return null;
}

function maisFrequente(lista) {
  const c = {};
  lista.forEach(x => { c[x] = (c[x] || 0) + 1; });
  return Object.keys(c).sort((a, b) => c[b] - c[a])[0] || '';
}

function gerarDados(arquivos) {
  if (!Array.isArray(arquivos) || arquivos.length < 1 || arquivos.length > 2) {
    throw new Error('Envie 1 ou 2 planilhas.');
  }

  const lidas = arquivos.map(a => {
    try { return { nome: a.nome, ...lerPlanilha(Buffer.from(a.b64, 'base64')) }; }
    catch (e) { throw new Error(`${a.nome}: ${e.message}`); }
  });

  const tipos = lidas.map(l => tipoPeloNome(l.nome) || tipoPeloConteudo(l));
  if (tipos.includes(null)) {
    throw new Error('Não deu para identificar qual é Saídas e qual é Entradas. Use "saidas" e "entradas" no nome dos arquivos.');
  }
  if (tipos.length === 2 && tipos[0] === tipos[1]) {
    throw new Error(`As duas planilhas foram identificadas como "${tipos[0]}". Envie uma de Saídas e uma de Entradas.`);
  }

  const out = { gerado_em: new Date().toISOString(), saidas: null, entradas: null };
  const avisos = [];

  lidas.forEach((l, i) => {
    const t = tipos[i];
    const cnpjs = t === 'saidas' ? l.emissores : l.destinatarios;
    const coluna = t === 'saidas' ? COL_EMISSOR : COL_DEST;
    const distintos = new Set(cnpjs).size;
    if (distintos > 1) avisos.push(`${l.nome}: ${distintos} CNPJs diferentes na coluna ${coluna} (esperado 1).`);
    out[t] = { cnpj: maisFrequente(cnpjs), notas: l.notas };
    l.avisos.forEach(a => avisos.push(`${l.nome}: ${a}`));
  });

  if (out.saidas && out.entradas && out.saidas.cnpj !== out.entradas.cnpj) {
    avisos.push(`CNPJ das Saídas (${out.saidas.cnpj}) é diferente do das Entradas (${out.entradas.cnpj}).`);
  }

  fs.writeFileSync(ARQ_JSON, JSON.stringify(out, null, 2), 'utf8');

  const resumo = t => out[t] ? ({
    cnpj: out[t].cnpj,
    qtd: out[t].notas.length,
    total: out[t].notas.reduce((s, n) => s + (n.valor || 0), 0),
  }) : null;
  return { ok: true, resumo: { saidas: resumo('saidas'), entradas: resumo('entradas') }, avisos };
}

// ---------- HTTP ----------
function lerBody(req) {
  return new Promise((resolve, reject) => {
    let n = 0; const partes = [];
    req.on('data', c => {
      n += c.length;
      if (n > MAX_BODY) { reject(new Error('Arquivos grandes demais.')); req.destroy(); return; }
      partes.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(partes).toString('utf8')));
    req.on('error', reject);
  });
}

const json = (res, code, obj) => {
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Private-Network': 'true',
  });
  res.end(JSON.stringify(obj));
};

module.exports = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Allow-Private-Network': 'true',
    });
    return res.end();
  }
  try {
    if (req.method === 'GET' && (req.url === '/' || req.url === '/index.html')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(fs.readFileSync(path.join(__dirname, 'index.html')));
    }
    if (req.method === 'GET' && req.url === '/status') return json(res, 200, auto.status);
    if (req.method === 'GET' && req.url === '/config') {
      return json(res, 200, {
        crc: auto.config.crc(),
        senha: auto.config.senha(),
        pasta: auto.config.pasta(),
        notificar: auto.config.notificar(),
      });
    }

    if (req.method === 'POST' && req.url === '/parar') {
      await auto.parar();
      return json(res, 200, { ok: true });
    }

    if (req.method === 'POST' && req.url === '/gerar') {
      const { arquivos } = JSON.parse(await lerBody(req));
      try { return json(res, 200, gerarDados(arquivos)); }
      catch (e) { return json(res, 200, { ok: false, erro: e.message }); }
    }

    if (req.method === 'POST' && req.url === '/iniciar') {
      if (!fs.existsSync(ARQ_JSON)) return json(res, 200, { ok: false, erro: 'dados.json não existe. Gere o JSON primeiro.' });
      if (['login', 'consulta'].includes(auto.status.fase)) return json(res, 200, { ok: false, erro: 'Automação já em andamento.' });
      const bodyTxt = await lerBody(req).catch(() => '{}');
      let cfg = {};
      try { cfg = JSON.parse(bodyTxt || '{}'); } catch (_) { }
      const dados = JSON.parse(fs.readFileSync(ARQ_JSON, 'utf8'));
      auto.rodar(dados, {
        crc: (cfg.crc || '').trim(),
        senha: cfg.senha || '',
      }).catch(e => console.error(e));
      return json(res, 200, { ok: true });
    }

    res.writeHead(404); res.end('Não encontrado');
  } catch (e) {
    json(res, 500, { ok: false, erro: e.message });
  }
}).listen(PORT, '127.0.0.1');
