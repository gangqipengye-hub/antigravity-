# Antigravity Miya Theme 2.0 · 星弥主题 2.0

非官方 Windows 主题伴侣。它通过本机回环 Chrome DevTools Protocol（CDP）给 Google Antigravity 桌面端加上星弥壁纸、磨砂界面、桌宠和上下文监视，**不修改** Antigravity 的安装文件。

Unofficial Windows companion. It themes the Google Antigravity desktop app over loopback CDP and never modifies Antigravity installation files.

## 快速开始 · Quick start

需要 Node.js 22+、Windows 10/11、已安装的 Antigravity，以及 WebView2 Runtime（Windows 11 通常已内置）。

1. 安装 [Node.js 22+](https://nodejs.org/)。
2. 双击 `start-windows.bat`，或在 PowerShell 中运行：

```powershell
.\start-windows.ps1
```

3. 启动器会：
   - 在 `127.0.0.1:19839` 打开伴侣服务（可用环境变量 `MIYA_PORT` 修改）
   - 以 `--remote-debugging-port=0 --remote-debugging-address=127.0.0.1` 重新启动 Antigravity
   - 读取 `%APPDATA%\Antigravity\DevToolsActivePort`
   - 只通过 `127.0.0.1` 连接 CDP，并用 `Runtime.evaluate` 注入主题
   - 首次运行时用系统自带的 `csc.exe` 编译桌宠宿主

没有 Antigravity 时，也可以先看浏览器预览：

```powershell
node .\relaunch-antigravity-miya.mjs --demo-only --open
```

预览地址：`http://127.0.0.1:19839/demo`

可选静默自启（无控制台窗口）。登录后会在后台等待；点击原来的 Antigravity 图标即可带起主题。可随时关闭：

```powershell
.\install-windows-autostart.ps1
.\install-windows-autostart.ps1 -Disable
```

托盘图标可以显示/隐藏桌宠、把桌宠送回原位，或退出主题。

卸载并恢复原版界面：

```powershell
node .\uninstall.mjs
```

卸载会停止伴侣和托盘进程、删除主题自己的启动项与编译残留，并结束当前带调试参数的 Antigravity，以便下次按原版方式启动。不会改安装目录，也不会删除无关的用户数据。导入的壁纸默认保留；加上 `--purge-wallpapers` 会一并删除。设置可用 `--purge-settings` 删除。若不想关闭正在运行的 Antigravity，加上 `--keep-antigravity`。

## 功能 · Features

- **双层壁纸库**：`themes/gallery/catalog.json` 支持动态 MP4 / 静态 JPG 切换、本地导入 MP4/WebM/JPG/PNG/WebP、自动轮换，以及 `/api/wallpaper/download`。
- **动态画面**：默认使用星海回眸杰作循环。视频铺满窗口且不拉伸，片尾交叉淡入以实现无缝循环；无法播放或系统要求减少动态时回退到静态图。可读性遮罩只加在界面文字附近，壁纸主体保持可见。
- **浏览器预览**：`/demo` 在未启动 Antigravity 时也能预览壁纸、磨砂界面、晶簇开场和桌宠。
- **星弥桌宠**：页面里只保留一只桌宠。画布用 Worker + `createImageBitmap` 解码 `miya-loop/sheets/poses/` 里的 12 张透明星裙姿势，带呼吸、漂浮、眨眼、点击星屑、平滑换姿、弹簧拖拽和中/英/日/韩气泡。拖动时使用拖拽姿势。拖到输入框上沿附近会吸附并改用坐下的 perch 姿势，再拖开即可离开。点击桌宠会在上下文卡片外侧显示用量（若记录里有额度也会显示）和一句星弥台词。完成与出错时分别使用 done、error 姿势并说话。
- **快捷光球**：悬停这只桌宠时出现材质 / 模糊 / 亮度 / 重播开场 / 设置，不再另放一只栖息小人。
- **Windows 托盘**：`MiyaPetHost.exe --tray` 提供显示/隐藏桌宠、回到原位、退出主题。
- **思考强度**：插在 `[data-testid="model-selector-trigger"]` 旁，四档 `低 / 中 / 高 / 超` 对应 `low / medium / high / xhigh`，读取 React fiber 的 `setSelectedModel` / `effortIndex`，界面变化时回退到菜单点击。
- **上下文监视**：读取 `~/.gemini/antigravity/brain/<cid>/.system_generated/logs/transcript.jsonl` 中 `PLANNER_RESPONSE` / `CHECKPOINT` 的 token 与缓存命中，显示 `#miya-ctx-dock`，并可一键发送 `/compact`。
- **晶簇开场**：`miya-loop/splash-choreography.js`，模式 `full` 4.5s、`fast` 2.4s、`off`、`once`（只自动播放一次），含 WebAudio 晶鸣。
- **对话路径**：在会话里右键文件路径，可选择在资源管理器中显示该文件。
- **五语界面**：`zh-CN`、`zh-TW`、`en`、`ja`、`ko`。

## 架构 · Architecture

```mermaid
flowchart LR
  bat["start-windows.bat"] --> launch["relaunch-antigravity-miya.mjs"]
  launch --> companion["Companion 127.0.0.1:19839"]
  launch --> app["Antigravity + loopback CDP"]
  app --> portFile["DevToolsActivePort"]
  portFile --> cdp["CDP Runtime.evaluate"]
  cdp --> host["miya-loop/host.js"]
  companion --> host
  launch --> pet["MiyaPetHost.exe WebView2"]
  pet --> companion
  companion --> brain["transcript.jsonl"]
  companion --> demo["/demo preview"]
```

伴侣服务只绑定 `127.0.0.1`。请求必须来自回环地址，`Host` 必须是本机端口，并拒绝转发头。来自网页的跨站 `Origin` 会被拒绝。Antigravity 页面源不是回环 HTTP 时，写操作需要本次运行生成的会话令牌。

The companion binds only to `127.0.0.1`. Remote hosts, forwarded headers, and non-loopback web origins are rejected. Mutating calls from the Antigravity page use a per-run session token.

## 目录 · Layout

```text
relaunch-antigravity-miya.mjs   launcher
start-windows.bat / .ps1        Windows entry points
install-windows-autostart.ps1   optional silent Startup watcher
start-windows-silent.vbs        hidden launcher used by autostart
uninstall.mjs                   stop companion, remove theme startup leftovers, restore stock launch
lib/                            companion, CDP, catalog, transcript, security
miya-loop/                      pet, splash, i18n, host injection, WebView2 host
themes/                         built-in starlight wallpaper library
demo/preview.html               standalone browser preview
tests/companion.test.mjs        node --test suite
```

素材：

默认壁纸 · Default hero wallpaper, `starlight-gaze` / Starlight Gaze · Miya / 星海回眸 · 星弥:

- `themes/starlight-miya/starlight_miya_masterpiece_16x9.jpg`
- `themes/starlight-miya/starlight_miya_masterpiece_16x9.mp4`
- `themes/gallery/preview_masterpiece.jpg`

仍可在壁纸库中切换的初版 · Earlier wallpaper, still selectable as `starlight-miya`:

- `themes/starlight-miya/starlight_miya_16x9.jpg`
- `themes/starlight-miya/starlight_miya_16x9.mp4`
- `themes/gallery/preview_starlight.jpg`

可选星裙场景 · Selectable gown scenes, each with a 1280×720 still, a 1280×720 10-second loop, and a thumbnail:

- `moonlit-lake` 月湖倒影 · 星弥: `themes/moonlit-lake/moonlit_lake_16x9.jpg`, `themes/moonlit-lake/moonlit_lake_16x9.mp4`, `themes/gallery/preview_moonlit_lake.jpg`
- `meteor-hill` 流星雨山丘 · 星弥: `themes/meteor-hill/meteor_hill_16x9.jpg`, `themes/meteor-hill/meteor_hill_16x9.mp4`, `themes/gallery/preview_meteor_hill.jpg`
- `crystal-observatory` 水晶天文台 · 星弥: `themes/crystal-observatory/crystal_observatory_16x9.jpg`, `themes/crystal-observatory/crystal_observatory_16x9.mp4`, `themes/gallery/preview_crystal_observatory.jpg`
- `snow-aurora` 雪夜极光 · 星弥: `themes/snow-aurora/snow_aurora_16x9.jpg`, `themes/snow-aurora/snow_aurora_16x9.mp4`, `themes/gallery/preview_snow_aurora.jpg`
桌宠姿势 · Desktop pet poses, 12 transparent 1024×1024 PNGs:

- `miya-loop/sheets/poses/idle.png`
- `miya-loop/sheets/poses/wave.png`
- `miya-loop/sheets/poses/cheer.png`
- `miya-loop/sheets/poses/coding.png`
- `miya-loop/sheets/poses/curious.png`
- `miya-loop/sheets/poses/sleepy.png`
- `miya-loop/sheets/poses/star_hop.png`
- `miya-loop/sheets/poses/perch.png`
- `miya-loop/sheets/poses/blink.png`
- `miya-loop/sheets/poses/drag.png`
- `miya-loop/sheets/poses/done.png`
- `miya-loop/sheets/poses/error.png`
- `miya-loop/sheets/manifest.json`

附加视频 · Extra video, not a wallpaper:

- `videos/miya_romance_long.mp4`：约 58 秒、848×480、H.264 yuv420p 的星弥长片。它保存在仓库里，不会进入壁纸库，也不会替换默认的 Starlight Gaze。

## 测试 · Tests

```powershell
node --test
```

覆盖回环安全、图库与 API、自定义静态/动态壁纸导入、transcript token/缓存解析、桌宠吸附、文件路径识别、主题残留清理、i18n，以及精灵 manifest。

## 安全边界 · Security

- 不改 `app.asar`，不写 Antigravity 安装目录。
- CDP 与伴侣服务都只走 `127.0.0.1`。
- 调试端口由 Chromium 选择，并从 `DevToolsActivePort` 读取。
- 本项目与 Google 无隶属关系。Antigravity 是其权利人的产品名称。

## License

MIT. See `LICENSE`.

`miya-loop/webview2/` redistributes Microsoft Edge WebView2 binaries under the license in `miya-loop/webview2/LICENSE.txt` and the notices in `miya-loop/webview2/NOTICE.txt`.
