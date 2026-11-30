!include "MUI2.nsh"

!ifndef VERSION
  !define VERSION "3.0.0"
!endif

!ifndef INPUT_EXE
  !define INPUT_EXE "..\target\release\glaunch.exe"
!endif

!ifndef OUTPUT_EXE
  !define OUTPUT_EXE "..\release\GLaunch-${VERSION}-Setup.exe"
!endif

Unicode true
Name "GLaunch"
OutFile "${OUTPUT_EXE}"
InstallDir "$LOCALAPPDATA\Programs\GLaunch"
InstallDirRegKey HKCU "Software\GLaunch" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma

!define MUI_ICON "..\assets\icon.ico"
!define MUI_UNICON "..\assets\icon.ico"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\GLaunch.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Launch GLaunch"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "English"

Section "GLaunch" SecMain
  SetOutPath "$INSTDIR"
  File /oname=GLaunch.exe "${INPUT_EXE}"
  File /oname=icon.ico "..\assets\icon.ico"

  WriteUninstaller "$INSTDIR\Uninstall GLaunch.exe"

  WriteRegStr HKCU "Software\GLaunch" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GLaunch" "DisplayName" "GLaunch"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GLaunch" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GLaunch" "Publisher" "Gbite"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GLaunch" "DisplayIcon" "$INSTDIR\GLaunch.exe,0"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GLaunch" "UninstallString" '"$INSTDIR\Uninstall GLaunch.exe"'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GLaunch" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GLaunch" "NoRepair" 1

  CreateDirectory "$SMPROGRAMS\GLaunch"
  CreateShortCut "$SMPROGRAMS\GLaunch\GLaunch.lnk" "$INSTDIR\GLaunch.exe" "" "$INSTDIR\GLaunch.exe" 0
  CreateShortCut "$SMPROGRAMS\GLaunch\Uninstall GLaunch.lnk" "$INSTDIR\Uninstall GLaunch.exe"
  CreateShortCut "$DESKTOP\GLaunch.lnk" "$INSTDIR\GLaunch.exe" "" "$INSTDIR\GLaunch.exe" 0
SectionEnd

Section "Uninstall"
  Delete "$DESKTOP\GLaunch.lnk"
  Delete "$SMPROGRAMS\GLaunch\GLaunch.lnk"
  Delete "$SMPROGRAMS\GLaunch\Uninstall GLaunch.lnk"
  RMDir "$SMPROGRAMS\GLaunch"

  Delete "$INSTDIR\GLaunch.exe"
  Delete "$INSTDIR\icon.ico"
  Delete "$INSTDIR\Uninstall GLaunch.exe"
  RMDir "$INSTDIR"

  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\GLaunch"
  DeleteRegKey HKCU "Software\GLaunch"
SectionEnd
