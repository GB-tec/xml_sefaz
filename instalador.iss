; Script para Inno Setup 6 (opcional: compila tudo em um unico Setup-SEFAZ-NFe.exe)
[Setup]
AppName=GB_XML
AppVersion=1.0
DefaultDirName={localappdata}\GB_XML
DefaultGroupName=GB_XML
OutputBaseFilename=GB_XML
Compression=lzma
SolidCompression=yes
PrivilegesRequired=lowest

[Files]
Source: "server.js"; DestDir: "{app}"; Flags: ignoreversion
Source: "automacao.js"; DestDir: "{app}"; Flags: ignoreversion
Source: "nfe-html-to-xml.js"; DestDir: "{app}"; Flags: ignoreversion
Source: "index.html"; DestDir: "{app}"; Flags: ignoreversion
Source: "package.json"; DestDir: "{app}"; Flags: ignoreversion
Source: "package-lock.json"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "bandeja.ps1"; DestDir: "{app}"; Flags: ignoreversion
Source: "iniciar-bandeja.vbs"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\GB_XML"; Filename: "wscript.exe"; Parameters: """{app}\iniciar-bandeja.vbs"""; WorkingDir: "{app}"
Name: "{autodesktop}\GB_XML"; Filename: "wscript.exe"; Parameters: """{app}\iniciar-bandeja.vbs"""; WorkingDir: "{app}"

[Run]
Filename: "cmd.exe"; Parameters: "/c cd /d ""{app}"" && npm install --omit=dev"; StatusMsg: "Instalando dependencias..."; Flags: runhidden waituntilterminated
Filename: "wscript.exe"; Parameters: """{app}\iniciar-bandeja.vbs"""; Description: "Iniciar SEFAZ NF-e na bandeja"; Flags: nowait postinstall skipifsilent
