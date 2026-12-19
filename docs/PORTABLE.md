# Windows x64 便携版构建与验证

在装有 WebView2 的 Windows x64 电脑上，准备稳定版 Rust MSVC、Visual Studio C++ Build Tools（含 Windows SDK 和 x64 CRT 可再发行文件）、Python 3.10 以上和 Node.js 22.4 以上。

运行 `npm run build:portable`。构建会根据 Cargo.lock 编译桌面程序，嵌入网页和离线识别模型。若找不到 CRT，可设置环境变量 `PORTAU_VC_CRT` 指向实际的 Microsoft.VC*.CRT x64 目录。

生成的 `out/Portau-Lens-Public-<版本>-Windows-x64-Portable.zip` 只包含 EXE、运行库、许可和[使用说明](PORTABLE.txt)。构建脚本会核验 ZIP、解压自检，在临时数据目录中检查离线识别、手动录入、悬浮窗和重启后日志。正常配置、配置根目录冲突和下级存储目录冲突都会单独测试。

可将 `PORTAU_TEST_LATE` 指向完整的 WebP 测试画面（比分 21 比 24，建议打出 5），用模拟视频流替代手动录入。该文件仅供本机测试，不会打进程序。测试不访问实际屏幕。

## 启动故障

应用会检查 WebView2 配置路径，沿 `EBWebView\Default\Local Storage\leveldb` 核对已存在的目录并在最深一级测试写入。如果创建窗口失败，会在原目录中取消额外的后台运行参数重试。若目录不可写或重试失败，则使用同一数据根目录下独立的 `WebView2-Recovery`。恢复模式不会搬移或重置原配置。启动异常的诊断信息写入 `startup-error.log`，包括运行时版本、尝试的目录和原始错误。分享前可隐去个人路径。

若要手动打开恢复模式，在解压目录用 PowerShell 运行 `& '.\Portau Lens.exe' --recovery`。正常模式和恢复模式各自保存对局日志和偏好，识别样本目录共用。
