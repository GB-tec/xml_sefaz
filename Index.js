const { chromium } = require('playwright');
const { exec } = require('child_process');

// Credenciais fixas (uso pessoal)
const LOGIN = 'MT004172OO6';
const SENHA = 'FENIX0434';

const URL_LOGIN = 'https://www.sefaz.mt.gov.br/acesso/pages/login/login.xhtml';
const URL_NFE = 'https://www.sefaz.mt.gov.br/nfe/pages/consultanfefechada/consultaNFeRestrita.xhtml';

// Elemento que confirma o login no e-PAC (fica dentro de um div display:none,
// por isso a checagem é "existe no DOM", não "visível")
const SEL_LOGADO = 'app-c002-usuario-logado span';
const TIMEOUT_LOGIN_MS = 5 * 60 * 1000; // tempo para você resolver captcha/clicar em Entrar

// Alerta sonoro + popup no Windows
function alertar(msg) {
  console.log(`\n>>> ALERTA: ${msg}\n`);
  const ps = `[System.Media.SystemSounds]::Exclamation.Play(); ` +
    `Add-Type -AssemblyName PresentationFramework; ` +
    `[System.Windows.MessageBox]::Show('${msg}','SEFAZ') | Out-Null`;
  exec(`powershell -NoProfile -Command "${ps}"`);
}

const URL_LOGADO = 'paginainicial.xhtml'; // página que abre após o login

const dormir = ms => new Promise(r => setTimeout(r, ms));

// Procura o texto do usuário em todos os frames da aba (e-PAC fica em iframe)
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

// Vigia as abas até a URL de logado aparecer; depois tenta confirmar pelo elemento
async function esperarLogado(context, timeoutMs) {
  const fim = Date.now() + timeoutMs;
  while (Date.now() < fim) {
    for (const p of context.pages()) {
      if (!p.url().includes(URL_LOGADO)) continue;

      // URL confirmada. Dá até 10s para o iframe do e-PAC trazer o usuário.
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

(async () => {
  const context = await chromium.launchPersistentContext('C:\\perfil-sefaz', {
    channel: 'chrome',
    headless: false,
    chromiumSandbox: true, // tira o aviso "--no-sandbox" do Chrome
    ignoreDefaultArgs: ['--enable-automation'],
    args: ['--disable-blink-features=AutomationControlled'],
    locale: 'pt-BR',
    timezoneId: 'America/Cuiaba',
  });

  const page = context.pages()[0] || await context.newPage();
  await page.goto(URL_LOGIN, { waitUntil: 'domcontentloaded' });

  // Se o perfil já estiver logado, o formulário não aparece
  const temForm = await page.locator('#formLogin\\:inputLogin')
    .waitFor({ state: 'visible', timeout: 15000 }).then(() => true).catch(() => false);

  if (temForm) {
    await page.fill('#formLogin\\:inputLogin', LOGIN);
    await page.fill('#formLogin\\:inputSenha', SENHA);
    console.log('Login e senha preenchidos. Resolva o captcha (se houver) e clique em Entrar.');
  }

  // Passo 1: vigiar o elemento de logado
  const logado = await esperarLogado(context, TIMEOUT_LOGIN_MS);
  if (!logado) {
    alertar('Login NAO identificado no tempo limite.');
    await context.close();
    process.exit(2);
  }

  // Passo 2: alerta
  alertar(`Logado: ${logado.texto}`);

  // Passo 3: abrir a consulta de NF-e e esperar a página carregar
  await logado.page.goto(URL_NFE, { waitUntil: 'domcontentloaded' });
  await logado.page.waitForLoadState('networkidle');

  // Se a sessão não valeu para este módulo, o SEFAZ devolve para o login
  if (/login\.xhtml/i.test(logado.page.url())) {
    alertar('A consulta NF-e redirecionou para o login. Sessao nao compartilhada.');
  } else {
    console.log('Consulta NF-e carregada:', logado.page.url());
    // TODO: trocar por um seletor real da tela, ex.:
    // await logado.page.waitForSelector('#formConsulta\\:campoChave', { state: 'visible' });
  }

  await logado.page.waitForTimeout(30000); // mantém aberto para conferência
  await context.close();
})();
