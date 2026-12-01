# perch-plugin

栖声（App 仓库 `perch`）的内置插件维护仓库。插件是独立的 JS 脚本，由 App 内的 JavaScriptCore 运行，遵循 `plugin.json` 与导出方法的插件协议；不包含 Node.js 运行时、桌面进程或原生代码。

## 目录

| 目录 | 插件 ID | 版本 | 来源与许可 | 分发方式 |
| --- | --- | --- | --- | --- |
| `netease/` | `netease` | 0.1.14 | 改编自 `sogud/mygo-music-netease`，AGPL-3.0 | 随 App 内置 |
| `subsonic/` | `subsonic` | 0.1.10 | 改编自 `TexasOct/mygo-subsonic`，AGPL-3.0 | 随 App 内置 |
| `bilibili/` | `bilibili` | 0.4.3 | 改编自 `GentleM4dman/mygo-music-bilibili`，MIT | 随 App 内置 |
| `lx-support/` | `lx-support` | 0.2.0 | 本项目维护；曲库模块部分改编自 `lx-music-mobile`，Apache-2.0 | 随 App 内置 |
| `demo/` | `demo` | 1.0.0 | 移植自 `mygo-music-mac` 示例插件，AGPL-3.0 | 仅 DEBUG 测试夹具 |

许可证与固定来源见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)；各插件目录保留原有的 `LICENSE`、`NOTICE`。

## 包格式

- 每个插件目录根部有且只有一个 `plugin.json`，入口文件由 `main` 指定。
- 安装用的 zip 解压后根目录必须直接是 `plugin.json`、`index.js` 等文件，不能多包一层目录，也不能在一个压缩包里放多个插件。
- 修改插件后递增 `plugin.json` 的 `version`。App 只在内置版本高于已安装版本时刷新内置副本；版本不变则不会更新已安装设备。
- 不要提交 `.ios-origin.json`、插件存储（`storage.json`、`settings.json`）、账号数据或构建产物。

## 与 App 同步

App 从自身 `MyGoMusic/Assets/BundledPlugins` 读取内置插件，`MyGoMusic/Assets/BundledSources.json` 记录来源仓库、目录与固定版本。在 App 仓库运行 `./scripts/sync-plugins.sh`（或设置 `PERCH_PLUGIN_DIR` 指向本仓库）即可：

1. 把各插件目录复制到 `Assets/BundledPlugins`，删除已移除的多余文件。
2. 在 `BundledSources.json` 写入 `repo`、`path` 与当前提交。
3. 在 App 内重新构建并运行插件与播放回归。

修改插件后递增 `plugin.json` 的 `version`，否则已安装设备不会刷新。

## 安装与发布

App 的安装器已支持记录「仓库 + 插件目录」（`.ios-origin.json` 的 `repo`、`path`）：安装与更新时取仓库 HEAD 归档，只读取该目录下的 `plugin.json`。该支持随下一个 App 构建发布；在此之前，非内置插件仍需单独的仓库或本地 zip 导入。

## 许可

各插件沿用上游许可证：`netease`、`subsonic`、`demo` 为 AGPL-3.0，`bilibili` 为 MIT，`lx-support` 为 Apache-2.0 及其 `NOTICE` 中的附加说明。分发修改版本时应同时提供对应源码。
