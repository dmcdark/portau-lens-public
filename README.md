# Portau Lens · 波陶牌助手

Portau Lens 从 Warframe 游戏画面识别牌桌、手牌和比分，给出出牌或换牌建议。截图在本地处理，可手动校对并导出对局日志。策略仍在实战验证中。

## Windows 桌面版

从 [GitHub Releases](https://github.com/furyth666/portau-lens-public/releases/latest) 下载并解压 Windows x64 便携包，打开目录中的 `Portau Lens.exe`。从源码启动需安装 Node.js 22 或以上版本，在项目目录运行：

```powershell
npm ci
npm run desktop
```

1. 轮到自己时，点 **实时抓取** 并选择 Warframe 窗口。连续两次识别一致后，助手会显示建议。
2. 在牌桌上校对识别有误的手牌和比分。要比较付费换牌，勾选游戏中本回合可换的手牌。
3. 点 **悬浮建议** 在游戏时查看下一手，点 **返回牌桌** 可继续校对。

如需打包，运行 `npm run build:win`，生成的程序位于 `out/Portau Lens/`。

## 网页版

在项目目录运行 `npm start`（Node.js 22+），或用 Docker 运行 `docker compose up --build -d`。打开 [本地页面](http://127.0.0.1:8080)，拖入或粘贴完整牌桌截图，保留双方手牌、中央牌位和比分。

桌面版和网页版各自保存日志。在 **对局日志** 中记录实际操作和终局比分，可导出 JSON，也可导入已有记录。

实战推荐针对庄家，每个候选动作模拟 128 次。庄家的单换倾向采用三组参数，实际游戏胜率还需实战验证。

本项目为非官方工具。Warframe 和游戏图像归各自权利人所有。
