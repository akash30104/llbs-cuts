; Custom NSIS hooks for LLBS Cuts
; Ensures any running LLBS Cuts.exe (or orphaned ffmpeg/ffprobe child processes)
; is closed cleanly before installing or upgrading.

!macro customCheckAppRunning
  nsExec::ExecToLog 'taskkill /IM "LLBS Cuts.exe"'
  Sleep 1200
  nsExec::ExecToLog 'taskkill /F /IM "LLBS Cuts.exe" /T'
  nsExec::ExecToLog 'taskkill /F /IM "ffmpeg.exe" /T'
  nsExec::ExecToLog 'taskkill /F /IM "ffprobe.exe" /T'
  Sleep 500
!macroend
