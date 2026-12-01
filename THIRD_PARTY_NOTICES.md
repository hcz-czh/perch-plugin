# 第三方来源与许可

本仓库的插件基于以下上游项目。修改版本按对应许可证分发；分发时需同时提供本仓库源码。

## netease

- 上游：`sogud/mygo-music-netease`，固定修订 `a002c95af3dd5036b329a328a817799ca061b6f6`
- 原始来源：`egoist/mygo-cloudmusic`
- 许可：AGPL-3.0，见 `netease/LICENSE`
- 本项目修改：增加二维码与账号登录（`signInMethods`、`signIn` 的 `method` 参数）、评论字段（头像、地点、引用回复），并把 -601 登录回退、扫码超时恢复与 -460 播放回退合入源码，版本 `0.1.14`
- 说明：`index.js` 中的 EAPI 协议密钥是客户端共用常量，不是用户凭据；账号密码不写入插件存储

## subsonic

- 上游：`TexasOct/mygo-subsonic`，固定修订 `ad7da36c72a3cfb018d3307e394a58c4e55c390f`
- 许可：AGPL-3.0，见 `subsonic/LICENSE`
- 本项目修改：无源码改动，版本 `0.1.10`

## bilibili

- 上游：`GentleM4dman/mygo-music-bilibili`，固定修订 `43d15cca5f2eb3616bb7718a752b8e240b6c5cc5`
- 许可：MIT，见 `bilibili/LICENSE`
- 本项目修改：`stream` 直接返回 M4A 地址并内置分 P 读取入口，移除 ffmpeg 转 WAV 调用，版本 `0.4.3`

## demo

- 上游：`mygo-music-mac` 的示例插件，固定修订 `298c88a`
- 许可：AGPL-3.0，见 `demo/NOTICE`
- 本项目修改：`stream` 改为返回沙盒生成的 WAV，不再依赖内置音频文件；仅作为 DEBUG 测试夹具，不随 Release 分发

## lx-support

- 维护方：本项目
- 许可：Apache-2.0，见 `lx-support/LICENSE` 与 `lx-support/NOTICE`
- 第三方部分：`lx-catalog.js` 部分改编自 `lyswhut/lx-music-mobile`，参考修订 `0669d1b6d419967822ff52ec06e50b9613bfd136`（v1.9.2）
- 说明：不随附任何第三方自定义音源脚本；用户导入的脚本是用户自行信任的代码
