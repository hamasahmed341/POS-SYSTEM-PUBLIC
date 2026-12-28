cd D:\DastakPOS
$pt = "$env:ANDROID_HOME\platform-tools"
[Environment]::SetEnvironmentVariable('Path', [Environment]::GetEnvironmentVariable('Path','User') + ";$pt", 'User')
$env:Path += ";$pt"
adb devices


npx jest
npx react-native start --reset-cache


& "$env:ANDROID_HOME\platform-tools\adb.exe" reverse tcp:8081 tcp:8081