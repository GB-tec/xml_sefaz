const { app, BrowserWindow, Tray, Menu, Notification, dialog, shell, ipcMain } = require('electron');
const fs = require('fs');
const path = require('path');

const URL_APP = 'https://gb-tec.github.io/xml_sefaz/';
const ICONE = path.join(__dirname, 'icon.ico');
let tray, win, cfg, arqCfg, auto;

const salvar = () => fs.writeFileSync(arqCfg, JSON.stringify(cfg, null, 2));
const abrirNavegador = () => shell.openExternal(URL_APP);

function abrirPainel() {
  if (!win) {
    win = new BrowserWindow({
      width: 540,
      height: 750,
      resizable: false,
      icon: ICONE,
      autoHideMenuBar: true,
      show: false,
      webPreferences: { nodeIntegration: true, contextIsolation: false },
    });
    win.loadFile(path.join(__dirname, 'painel.html'));
    win.on('close', e => {
      if (!app.isQuitting) {
        e.preventDefault();
        win.hide();
      }
    });
  }
  win.show();
  win.focus();
}

function notificar(titulo, corpo) {
  if (!cfg.notificar || !Notification.isSupported()) return;
  const n = new Notification({ title: titulo, body: corpo, icon: ICONE, silent: false });
  n.on('click', () => shell.openPath(cfg.pasta));
  n.show();
}

function menu() {
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Abrir painel / Configurações', click: abrirPainel },
    { label: 'Abrir no navegador', click: abrirNavegador },
    { type: 'separator' },
    {
      label: `Local de salvar: ${cfg.pasta.replace(/&/g, '&&')}`, click: async () => {
        const r = await dialog.showOpenDialog({ defaultPath: cfg.pasta, properties: ['openDirectory', 'createDirectory'] });
        if (!r.canceled) { cfg.pasta = r.filePaths[0]; salvar(); menu(); }
      }
    },
    {
      label: 'Notificar ao finalizar', type: 'checkbox', checked: cfg.notificar,
      click: i => { cfg.notificar = i.checked; salvar(); }
    },
    { type: 'separator' },
    { label: 'Parar automação', click: () => auto && auto.parar() },
    { label: 'Sair', click: () => { app.isQuitting = true; app.quit(); } },
  ]));
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', abrirPainel);
  app.on('window-all-closed', () => { });
  app.whenReady().then(() => {
    app.setAppUserModelId('br.com.gbsistemas.sefazxml');
    const dados = app.getPath('userData');
    fs.mkdirSync(dados, { recursive: true });
    arqCfg = path.join(dados, 'config.json');
    cfg = { pasta: path.join(app.getPath('documents'), 'XML-SEFAZ'), notificar: true, crc: '', senha: '' };
    try { Object.assign(cfg, JSON.parse(fs.readFileSync(arqCfg, 'utf8'))); } catch (_) { }

    process.env.DADOS_DIR = dados;
    auto = require('./automacao');
    auto.config.pasta = () => cfg.pasta;
    auto.config.crc = () => cfg.crc || '';
    auto.config.senha = () => cfg.senha || '';
    auto.config.notificar = () => cfg.notificar !== false;
    auto.config.aoFinalizar = notificar;

    ipcMain.handle('get-config', () => cfg);
    ipcMain.handle('save-config', (_, novo) => {
      Object.assign(cfg, novo);
      salvar();
      menu();
      return true;
    });
    ipcMain.handle('choose-folder', async (_, atual) => {
      const r = await dialog.showOpenDialog(win, { defaultPath: atual || cfg.pasta, properties: ['openDirectory', 'createDirectory'] });
      return r.canceled ? null : r.filePaths[0];
    });
    ipcMain.handle('open-browser', abrirNavegador);
    ipcMain.handle('stop-auto', () => auto.parar());
    ipcMain.handle('get-status', () => auto.status);

    tray = new Tray(ICONE);
    tray.setToolTip('SEFAZ XML');
    tray.on('click', abrirPainel);
    tray.on('double-click', abrirPainel);
    menu();

    const server = require('./server');
    server.on('error', e => { dialog.showErrorBox('SEFAZ XML', `Não foi possível iniciar o servidor: ${e.message}`); app.quit(); });
    server.on('listening', abrirNavegador);
  });
}
