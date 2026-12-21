# bandeja.ps1 - Inicia o servidor local em segundo plano e exibe icone na bandeja
$ErrorActionPreference = 'SilentlyContinue'

# URL que sera aberta no navegador
$URL_PAINEL = 'https://gb-tec.github.io/xml_sefaz/'
$PASTA = Split-Path -Parent $MyInvocation.MyCommand.Path

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

# Evita duas instancias ao mesmo tempo
$created = $false
$mutex = New-Object System.Threading.Mutex($true, 'Global\SefazNfeBandejaMutex', [ref]$created)
if (-not $created) {
    Start-Process $URL_PAINEL
    exit
}

$script:procNode = $null

function Iniciar-Servidor {
    if ($script:procNode -and -not $script:procNode.HasExited) {
        try { $script:procNode.Kill() } catch {}
        $script:procNode = $null
    }
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = 'node'
    $psi.Arguments = 'server.js'
    $psi.WorkingDirectory = $PASTA
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    $psi.EnvironmentVariables['SEM_NAVEGADOR'] = '1'
    $script:procNode = [System.Diagnostics.Process]::Start($psi)
}

function Esperar-Servidor {
    for ($i = 0; $i -lt 20; $i++) {
        try {
            $tcp = New-Object System.Net.Sockets.TcpClient('127.0.0.1', 3000)
            $tcp.Close()
            return $true
        } catch {
            Start-Sleep -Milliseconds 250
        }
    }
    return $false
}

Iniciar-Servidor
$null = Esperar-Servidor
Start-Process $URL_PAINEL

# Icone na bandeja
$tray = New-Object System.Windows.Forms.NotifyIcon
$tray.Icon = [System.Drawing.SystemIcons]::Application
$tray.Text = 'SEFAZ NF-e - Automacao'
$tray.Visible = $true

$menu = New-Object System.Windows.Forms.ContextMenuStrip

$itemAbrir = $menu.Items.Add('Abrir no navegador')
$itemAbrir.Add_Click({ Start-Process $URL_PAINEL })

$itemReiniciar = $menu.Items.Add('Reiniciar servidor')
$itemReiniciar.Add_Click({
    Iniciar-Servidor
    $null = Esperar-Servidor
    $tray.ShowBalloonTip(2000, 'SEFAZ NF-e', 'Servidor reiniciado.', [System.Windows.Forms.ToolTipIcon]::Info)
})

$null = $menu.Items.Add('-')

$itemSair = $menu.Items.Add('Sair')
$itemSair.Add_Click({
    $tray.Visible = $false
    if ($script:procNode -and -not $script:procNode.HasExited) {
        try { $script:procNode.Kill() } catch {}
    }
    $tray.Dispose()
    [System.Windows.Forms.Application]::Exit()
})

$tray.ContextMenuStrip = $menu
$tray.Add_DoubleClick({ Start-Process $URL_PAINEL })

[System.Windows.Forms.Application]::Run()
$mutex.ReleaseMutex()
