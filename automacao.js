const fs = require('fs');
const path = require('path');
const { extrairDadosNfeNoBrowser, gerarXmlNfe } = require('./nfe-html-to-xml');

const URL_LOGIN = 'https://www.sefaz.mt.gov.br/acesso/pages/login/login.xhtml';
const URL_NFE = 'https://www.sefaz.mt.gov.br/nfe/pages/consultanfefechada/consultaNFeRestrita.xhtml';
const URL_LOGADO = 'paginainicial.xhtml';
const SEL_LOGADO = 'app-c002-usuario-logado span';
const TIMEOUT_LOGIN_MS = 5 * 60 * 1000;
const PERFIL = 'C:\\perfil-sefaz';

function resolverPastas(pastaDestino) {
  const limpa = String(pastaDestino || '').trim();
  const baseXml = limpa
    ? (path.basename(limpa).toLowerCase() === 'xml' ? limpa : path.join(limpa, 'XML'))
    : path.join(process.env.DADOS_DIR || __dirname, 'XML');
  return {
    saidas: path.join(baseXml, 'saidas'),
    entradas: path.join(baseXml, 'entradas'),
  };
}

// Seletores da tela consultaNFeRestrita.xhtml
const SEL = {
  campoChave: '#formInfoChaveRestrita\\:codgChaveAcessoRestrita',
  botaoConsultar: '#formInfoChaveRestrita\\:cBttnConsChaveAcessoRestrita',
  botaoImprimirCompleta: '#j_idt26',
  painelCompleta: '#imprNFeComplRest',
};

const PASTA_DIAG = path.join(process.env.DADOS_DIR || __dirname, 'diagnostico');

// Erro que para a automação e deixa o Chrome aberto para inspeção
class Pendente extends Error { }
let xmlJaFuncionou = false;

const dormir = ms => new Promise(r => setTimeout(r, ms));

// ---------- estado exposto para a página (GET /status) ----------
const status = { fase: 'parado', total: 0, feitas: 0, atual: '', erro: null, falhas: [], log: [] };
let contextoAtual = null;
let cancelado = false;

function log(msg) {
  const hora = new Date().toLocaleTimeString('pt-BR');
  status.log.push(`${hora}  ${msg}`);
  if (status.log.length > 200) status.log.shift();
  console.log(msg);
}

const config = {
  pasta: () => '',
  crc: () => '',
  senha: () => '',
  notificar: () => true,
  aoFinalizar: () => { },
};

async function parar() {
  cancelado = true;
  if (status.fase === 'login' || status.fase === 'consulta') {
    log('Parando automação a pedido do usuário...');
  }
  status.fase = 'parado';
  status.atual = '';
  if (contextoAtual) {
    const ctx = contextoAtual;
    contextoAtual = null;
    await ctx.close().catch(() => { });
  }
}

// ---------- detecção de login ----------
async function lerUsuario(p) {
  for (const f of p.frames()) {
    try {
      const loc = f.locator(SEL_LOGADO);
      if (await loc.count() > 0) {
        const t = ((await loc.first().textContent()) || '').trim();
        if (t) return t;
      }
    } catch (_) { /* frame navegando */ }
  }
  return null;
}

async function esperarLogado(context, timeoutMs) {
  const fim = Date.now() + timeoutMs;
  while (Date.now() < fim) {
    for (const p of context.pages()) {
      if (!p.url().includes(URL_LOGADO)) continue;
      const limite = Date.now() + 10000;
      let texto = null;
      while (!texto && Date.now() < limite) {
        texto = await lerUsuario(p);
        if (!texto) await dormir(500);
      }
      return { page: p, texto: texto || 'URL de logado detectada (elemento do e-PAC não encontrado)' };
    }
    await dormir(500);
  }
  return null;
}

// ---------- consulta e extração de uma chave ----------
// Procura o botão "Imprimir NFe Completa" no resultado
async function acharBotaoImprimirCompleta(page) {
  const loc = page.locator(SEL.botaoImprimirCompleta)
    .or(page.locator('button, a, [role="button"]').filter({ hasText: /Imprimir NFe Completa/i }));
  try {
    await loc.first().waitFor({ state: 'visible', timeout: 15000 });
    return loc.first();
  } catch (_) {
    return null;
  }
}

// Guarda HTML + print da tela e lista os botões/links visíveis, para ajustar os seletores
async function salvarDiagnostico(page, chave) {
  fs.mkdirSync(PASTA_DIAG, { recursive: true });
  const base = path.join(PASTA_DIAG, chave);
  await fs.promises.writeFile(`${base}.html`, await page.content(), 'utf8').catch(() => { });
  await page.screenshot({ path: `${base}.png`, fullPage: true }).catch(() => { });
  const itens = await page.evaluate(() =>
    [...document.querySelectorAll('button, a, input[type=submit], input[type=button]')]
      .filter(e => e.offsetParent !== null)
      .map(e => `${e.tagName.toLowerCase()} id="${e.id}" texto="${(e.innerText || e.value || '').trim().slice(0, 40)}"`)
  ).catch(() => []);
  log(`Botões/links visíveis: ${itens.join(' | ')}`);
  log(`Diagnóstico salvo em diagnostico\\${chave}.html e .png`);
}

// Clica no gatilho e salva o XML, seja download direto ou nova aba
async function salvarXml(page, gatilho, destino) {
  const ctx = page.context();
  const porDownload = page.waitForEvent('download', { timeout: 20000 }).then(d => ({ d })).catch(() => null);
  const porAba = ctx.waitForEvent('page', { timeout: 20000 }).then(p => ({ p })).catch(() => null);
  await gatilho.click();
  const r = await Promise.race([porDownload, porAba]);
  if (!r) throw new Error('O clique não gerou download nem nova aba');

  if (r.d) {
    await r.d.saveAs(destino);
  } else {
    await r.p.waitForLoadState('domcontentloaded').catch(() => { });
    const resp = await ctx.request.get(r.p.url());
    const corpo = await resp.text();
    await r.p.close().catch(() => { });
    fs.writeFileSync(destino, corpo, 'utf8');
  }
}

// Confere se o arquivo salvo é mesmo o XML da chave pedida
function validarXml(destino, chave) {
  const txt = fs.readFileSync(destino, 'utf8');
  if (!/<\?xml|<nfeProc|<NFe/i.test(txt)) {
    fs.unlinkSync(destino);
    throw new Error('o arquivo salvo não é um XML');
  }
  if (!txt.includes(chave)) {
    fs.unlinkSync(destino);
    throw new Error('o XML salvo não contém a chave consultada');
  }
}

async function preencherChave(campo, chave) {
  for (let tentativa = 1; tentativa <= 3; tentativa++) {
    await campo.click();
    await campo.press('Control+a');
    await campo.press('Backspace');
    await campo.press('Home');
    await campo.pressSequentially(chave, { delay: 25 });
    const atual = (await campo.inputValue()).replace(/\D/g, '');
    if (atual === chave) return atual;
    log(`Tentativa ${tentativa}: campo ficou com ${atual.length} dígitos (${atual}), esperado ${chave.length}. Tentando novamente...`);
    await dormir(300);
  }
  throw new Error(`Não foi possível preencher a chave corretamente no campo (máscara alterou os dígitos)`);
}

async function baixarXml(page, chave, destino) {
  // Página limpa a cada chave: evita pegar o botão de XML do resultado anterior
  await page.goto(URL_NFE, { waitUntil: 'load' });

  // O campo tem máscara (ui-inputmask): posiciona no início, digita e valida os 44 dígitos
  const campo = page.locator(SEL.campoChave);
  await campo.waitFor({ state: 'visible', timeout: 30000 });
  const preenchido = await preencherChave(campo, chave);
  log(`Consultando xml: ${preenchido}`);

  await page.click(SEL.botaoConsultar);
  await page.waitForLoadState('networkidle').catch(() => { });

  const botaoImprimir = await acharBotaoImprimirCompleta(page);
  if (!botaoImprimir) {
    await salvarDiagnostico(page, chave);
    if (!xmlJaFuncionou) {
      throw new Pendente('Consultei a primeira chave, mas não achei o botão "Imprimir NFe Completa". Salvei diagnostico\\' + chave + '.html e .png. O Chrome ficou aberto.');
    }
    throw new Error('botão "Imprimir NFe Completa" não localizado (ver pasta diagnostico)');
  }

  await botaoImprimir.click();
  await page.locator(SEL.painelCompleta).waitFor({ state: 'visible', timeout: 15000 });

  const dadosNfe = await page.evaluate(extrairDadosNfeNoBrowser);
  const xml = gerarXmlNfe(dadosNfe);
  fs.writeFileSync(destino, xml, 'utf8');
  validarXml(destino, chave);
  xmlJaFuncionou = true;
}

// ---------- execução ----------
async function rodar(dados, opts = {}) {
  const crc = String(opts?.crc || config.crc() || '').trim();
  const senha = String(opts?.senha || config.senha() || '');
  const pastaDestino = opts?.pastaDestino ?? config.pasta();
  if (status.fase === 'login' || status.fase === 'consulta') {
    throw new Error('Automação já em andamento');
  }
  const { chromium } = require('playwright'); // carregado só aqui

  // reinicia o estado (e fecha um Chrome deixado aberto numa rodada anterior)
  if (contextoAtual) { await contextoAtual.close().catch(() => { }); contextoAtual = null; }
  cancelado = false;
  Object.assign(status, { fase: 'login', total: 0, feitas: 0, atual: '', erro: null, falhas: [], log: [] });
  xmlJaFuncionou = false;

  const pastas = resolverPastas(pastaDestino);
  const itens = [
    ...(dados.saidas?.notas || []).map(n => ({ tipo: 'saidas', chave: n.chave })),
    ...(dados.entradas?.notas || []).map(n => ({ tipo: 'entradas', chave: n.chave })),
  ];
  status.total = itens.length;
  Object.values(pastas).forEach(p => fs.mkdirSync(p, { recursive: true }));
  log(`Salvando XMLs em: ${path.dirname(pastas.saidas)}`);

  try {
    log('Abrindo o Chrome...');
    contextoAtual = await chromium.launchPersistentContext(PERFIL, {
      channel: 'chrome',
      headless: false,
      chromiumSandbox: true,
      ignoreDefaultArgs: ['--enable-automation'],
      args: ['--disable-blink-features=AutomationControlled'],
      locale: 'pt-BR',
      timezoneId: 'America/Cuiaba',
    });
    const context = contextoAtual;
    const page = context.pages()[0] || await context.newPage();
    await page.goto(URL_LOGIN, { waitUntil: 'domcontentloaded' });

    const temForm = await page.locator('#formLogin\\:inputLogin')
      .waitFor({ state: 'visible', timeout: 15000 }).then(() => true).catch(() => false);
    if (temForm) {
      if (!crc || !senha) {
        throw new Error('Informe o CRC e a Senha na configuração antes de iniciar.');
      }
      await page.fill('#formLogin\\:inputLogin', crc);
      await page.fill('#formLogin\\:inputSenha', senha);
      log('CRC e senha preenchidos. Resolva o captcha (se houver) e clique em Entrar.');
    } else {
      log('Formulário de login não apareceu (sessão já ativa?). Vigiando o login...');
    }

    const logado = await esperarLogado(context, TIMEOUT_LOGIN_MS);
    if (cancelado) return;
    if (!logado) throw new Error('Login não identificado em 5 minutos.');
    log(`Logado: ${logado.texto}`);

    const pg = logado.page;
    await pg.goto(URL_NFE, { waitUntil: 'domcontentloaded' });
    await pg.waitForLoadState('networkidle');
    if (/login\.xhtml/i.test(pg.url())) {
      throw new Error('A consulta NF-e redirecionou para o login (sessão não compartilhada).');
    }
    log('Consulta NF-e aberta.');
    status.fase = 'consulta';

    for (const it of itens) {
      if (cancelado) return;
      const destino = path.join(pastas[it.tipo], `${it.chave}.xml`);
      status.atual = `${it.tipo}/${it.chave}`;

      if (fs.existsSync(destino)) { status.feitas++; continue; } // retomada: pula o que já existe

      let ultimoErro = null;
      for (let tentativa = 1; tentativa <= 2; tentativa++) {
        try {
          await baixarXml(pg, it.chave, destino);
          ultimoErro = null;
          break;
        } catch (e) {
          ultimoErro = e;
          if (tentativa === 1) {
            log(`Tentativa 1 falhou para ${it.tipo}/${it.chave} (${e.message}). Tentando novamente...`);
            await dormir(500);
          }
        }
      }

      if (!ultimoErro) {
        status.feitas++;
        log(`OK ${it.tipo}/${it.chave}.xml`);
      } else {
        const pastaErros = path.join(pastas[it.tipo], 'erros');
        fs.mkdirSync(pastaErros, { recursive: true });
        const caminhoPrint = path.join(pastaErros, `${it.chave}.png`);
        await pg.screenshot({ path: caminhoPrint, fullPage: true }).catch(() => { });
        log(`Print do erro salvo em ${it.tipo}/erros/${it.chave}.png`);

        if (ultimoErro instanceof Pendente) {
          status.fase = 'pendente';
          status.erro = ultimoErro.message;
          log(status.erro);
          config.aoFinalizar('SEFAZ: automação parada', status.erro);
          return; // mantém o Chrome aberto
        }
        status.falhas.push(it.chave);
        log(`FALHOU ${it.tipo}/${it.chave}: ${ultimoErro.message}`);
      }
    }

    status.fase = 'concluido';
    status.atual = '';
    config.aoFinalizar('SEFAZ: concluído', `${status.feitas} de ${status.total} XMLs baixados` + (status.falhas.length ? `, ${status.falhas.length} falha(s).` : '.'));
    await context.close();
    contextoAtual = null;
  } catch (e) {
    if (cancelado) return;
    status.fase = 'erro';
    status.erro = e.message;
    log(`ERRO: ${e.message}`);
    config.aoFinalizar('SEFAZ: erro', e.message);
    if (contextoAtual) { await contextoAtual.close().catch(() => { }); contextoAtual = null; }
  }
}

module.exports = { rodar, parar, status, config };