@echo off
rem ===========================================================================
rem  VTES bots - train the next generation of the value network
rem
rem  Double-click this file. It does one whole generation, in order:
rem    1. the bots play 100,000 games against each other (several hours),
rem    2. the network learns from those games (minutes, on the graphics card),
rem    3. the new model is tested against other bots,
rem    4. a report is written, and the model becomes the champion only if it
rem       is proven better.
rem
rem  You can leave it. A web page (reports\value\live.html) opens and shows
rem  where it is; it reloads itself. Close this window, or press Ctrl+C, to
rem  stop. Nothing is lost: double-click the file again and it carries on.
rem
rem  Needs: Node.js (the same as for the game) and Python with PyTorch
rem  (see docs\ml-training.md). If Python is missing, this says so first.
rem
rem  Extra settings can be typed after the file name in a console, for example:
rem     "Train VTES bots.bat" --games 1000 --epochs 3 --deals 20
rem ===========================================================================

title VTES bots - training
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found. It is the same program the game needs: install it from https://nodejs.org/ and run this again.
  pause
  exit /b 1
)
if not exist node_modules (
  echo The game's files are not installed yet. Double-click "Play VTES.bat" once first, then run this again.
  pause
  exit /b 1
)

rem Open the progress page a few seconds after the run starts (the run writes it first thing).
start "" /b cmd /c "timeout /t 10 /nobreak >nul & start "" "%~dp0reports\value\live.html""

call npm run generation -- %*
set CODE=%ERRORLEVEL%
echo.
if "%CODE%"=="0" (
  echo Done. The report is in the reports\value folder; the line above names the file.
) else (
  echo The run stopped. The message above says why. Run this file again to carry on.
)
pause
exit /b %CODE%
