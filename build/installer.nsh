; Extra installer steps (included by electron-builder's NSIS script).
;
; /SERVER=<address> sets the server Sonara opens on first start, for setting up several computers:
;   Sonara-Setup-0.1.0-x64.exe /S /SERVER=https://music.example.com
; The address is written next to Sonara.exe; the app adds it to its servers once and remembers that it did.
; (NSIS's GetOptions can't be used: it ends a value at the next "/", which every https:// address has.)

!include "LogicLib.nsh"
!include "FileFunc.nsh"

!ifndef BUILD_UNINSTALLER
; $R1 = the text after /SERVER= up to the next space, without surrounding quotes; "" when the option is missing.
Function SonaraServerOption
  ${GetParameters} $R0
  StrCpy $R1 ""
  StrLen $R4 $R0
  StrCpy $R3 0
  find:
    IntCmp $R3 $R4 done 0 done
    StrCpy $R5 $R0 8 $R3
    StrCmp $R5 "/SERVER=" found
    IntOp $R3 $R3 + 1
    Goto find
  found:
    IntOp $R3 $R3 + 8
    StrCpy $R1 $R0 "" $R3
    StrCpy $R5 $R1 1
    StrCmp $R5 '"' 0 unquoted
    ; Quoted: up to the closing quote.
    StrCpy $R1 $R1 "" 1
    StrCpy $R6 0
    quoted:
      StrCpy $R7 $R1 1 $R6
      StrCmp $R7 "" cut
      StrCmp $R7 '"' cut
      IntOp $R6 $R6 + 1
      Goto quoted
  unquoted:
    StrCpy $R6 0
    word:
      StrCpy $R7 $R1 1 $R6
      StrCmp $R7 "" cut
      StrCmp $R7 " " cut
      IntOp $R6 $R6 + 1
      Goto word
  cut:
    StrCpy $R1 $R1 $R6
  done:
FunctionEnd
!endif

!macro customInstall
  Call SonaraServerOption
  ${If} $R1 != ""
    FileOpen $R2 "$INSTDIR\server-preset.txt" w
    FileWrite $R2 $R1
    FileClose $R2
  ${EndIf}
!macroend

!macro customUnInstall
  Delete "$INSTDIR\server-preset.txt"
  ; An update runs the old uninstaller too; only a real uninstall removes the link handler and "open at sign-in".
  ${IfNot} ${isUpdated}
    DeleteRegKey HKCU "Software\Classes\sonara"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "com.opensonara.desktop"
  ${EndIf}
!macroend
