@echo off
setlocal
pushd "%~dp0" || exit /b 1
echo ==== FloodWarning TP.HCM - DEMO ====
echo Du lieu tam, khong ghi vao Atlas. Lan dau can Internet de tai MongoDB.
where node.exe >nul 2>&1 || goto :missing
where npm.cmd >nul 2>&1 || goto :missing
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)" || goto :missing
echo [1/4] Kiem tra thu vien...
for %%D in (backend frontend) do (
  pushd "%%D" || goto :error
  call npm.cmd ls --depth=0 --include=dev >nul 2>&1
  if errorlevel 1 (
    call npm.cmd install --include=dev --no-fund --no-audit || goto :error
  )
  popd
)
echo [2/4] Kiem thu backend...
call npm.cmd --prefix backend test || goto :error
echo [3/4] Kiem tra TypeScript va build giao dien...
call npm.cmd --prefix frontend run typecheck || goto :error
call npm.cmd --prefix frontend run build || goto :error
echo [4/4] Khoi dong va kiem tra demo...
cd /d backend
if /i "%~1"=="--check" (
  node demo.mjs --check || goto :error
) else (
  node demo.mjs || goto :error
)
popd
exit /b 0

:missing
echo Can Node.js 24 tro len va npm. Tai tai https://nodejs.org/
:error
echo [LOI] Demo chua san sang. Xem thong bao loi ben tren.
if /i not "%~1"=="--check" pause
exit /b 1
