# perch-plugin

栖声（App 仓库 `perch`）的内置插件维护仓库。插件是独立的 JS 脚本，由 App 内的 JavaScriptCore 运行，遵循 `plugin.json` 与导出方法的插件协议；不包含 Node.js 运行时、桌面进程或原生代码。

## 目录

| 目录 | 插件 ID | 版本 | 来源与许可 | 分发方式 |
| --- | --- | --- | --- | --- |
| `netease/` | `netease` | 0.1.13 | 改编自 `sogud/mygo-music-netease`，AGPL-3.0 | 随 App 内置 |
| `subsonic/` | `subsonic` | 0.1.10 | 改编自 `TexasOct/mygo-subsonic`，AGPL-3.0 | 随 App 内置 |
| `bilibili/` | `bilibili` | 0.4.2 | 改编自 `GentleM4dman/mygo-music-bilibili`，MIT | 随 App 内置 |
| `lx-support/` | `lx-support` | 0.2.0 | 本项目维护；曲库模块部分改编自 `lx-music-mobile`，Apache-2.0 | 随 App 内置 |
| `demo/` | `demo` | 1.0.0 | 移植自 `mygo-music-mac` 示例插件，AGPL-3.0 | 仅 DEBUG 测试夹具 |

许可证与固定来源见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)；各插件目录保留原有的 `LICENSE`、`NOTICE`。

## 包格式

- 每个插件目录根部有且只有一个 `plugin.json`，入口文件由 `main` 指定。
- 安装用的 zip 解压后根目录必须直接是 `plugin.json`、`index.js` 等文件，不能多包一层目录，也不能在一个压缩包里放多个插件。
- 修改插件后递增 `plugin.json` 的 `version`。App 只在内置版本高于已安装版本时刷新内置副本；版本不变则不会更新已安装设备。
- 不要提交 `.ios-origin.json`、插件存储（`storage.json`、`settings.json`）、账号数据或构建产物。

## 与 App 同步

App 当前从自身 `MyGoMusic/Assets/BundledPlugins` 读取内置插件，`MyGoMusic/Assets/BundledSources.json` 记录来源仓库与固定版本。本仓库建立后，同步流程尚待接入：

1. 在本仓库修改并递增版本，提交、打 tag。
2. 把插件目录同步到 App 的 `Assets/BundledPlugins`，更新 `BundledSources.json` 的来源与版本。
3. 在 App 内重新构建并运行插件与播放回归。

## 安装与发布

App 目前的安装器按「一个仓库对应一个插件包」工作：读取仓库的最新 release（zip asset 或源码包），并要求包内只有一个 `plugin.json`。从本仓库的单个插件目录安装需要先给安装器增加子目录或按插件名匹配 release 的支持，尚未实现。在此之前，非内置插件仍需单独的仓库或本地 zip 导入。

## 许可

各插件沿用上游许可证：`netease`、`subsonic`、`demo` 为 AGPL-3.0，`bilibili` 为 MIT，`lx-support` 为 Apache-2.0 及其 `NOTICE` 中的附加说明。分发修改版本时应同时提供对应源码。
