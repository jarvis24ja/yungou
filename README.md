# 云构 · 中国传统建筑数字基因库

[打开公开网站](https://jarvis24ja.github.io/yungou/) · [数字基因直达](https://jarvis24ja.github.io/yungou/#/3421:10647) · [下载工作台和完整前端](https://github.com/jarvis24ja/yungou/archive/refs/heads/main.zip) · [Figma 原稿（需访问权限）](https://www.figma.com/design/wNGzuzuKk2CZiPRltjMUAe/?node-id=3421-9673)

公开站可匿名访问。网站来自《建筑院设计》的「页面纯净版」，包含村落谱系、营造技艺、数字基因与问答演示。仓库保留可编辑源码、图层与样例数据、媒体、发布脚本、SQLite 联调示例和本机工作台。

## 第一次使用

1. 下载 ZIP 并解压。只浏览网站可直接打开 `01 打开网站.html`。系统说明见解压后的 [00 使用说明.html](./00%20使用说明.html)，含数据库对接、恢复旧版、协作和故障排查。
2. 使用工作台需安装 [Node.js](https://nodejs.org/) 22.15 或更新的 LTS 版本。Mac 双击 `打开云构工作台.command`，Windows 双击 `启动云构工作台.cmd`，或在终端执行 `npm ci` 和 `npm run studio`。初次安装依赖需要联网。
3. 点击「打开 Figma」，在「页面纯净版」编辑。通过 File → Save local copy 将包含图片视频的完整副本存入 `设计稿/`。工作台按修改时间选择最新副本。点击「仅同步预览」可先在本机检查。
4. 有仓库写权限的成员可以点击「同步并发布」，或在 Mac 双击 `一键发布到 GitHub.command`。需要本机安装 Git、curl、[GitHub CLI](https://cli.github.com/) 并以本人账号授权。已经同步过副本或只修改了配置时，可选择「发布当前预览」。
5. 完成后以「检查上线」核对公开网站。发送公开网址即可。访问受限时点「生成访客包」，将生成的独立 ZIP 交给访客。操作期间请保持工作台终端运行，结束后按 Control + C。

## 发布和隐私

- 站点由 [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site) 托管，使用 main 分支的 `/docs`。更新会保留公开网址。工作台在本机 127.0.0.1 运行，访客无需登录。下载工具不会授予仓库或 Figma 权限。
- 默认工作流读取本地 .fig，无需 Figma 令牌。可选「云端文字」通过 [Figma REST API](https://developers.figma.com/docs/rest-api/file-endpoints/) 读取现有画板和文字，需本人临时输入具备 `file_content:read` 的只读令牌。图片、布局、原型跳转、新画板等变更请保存完整副本。尽量保留原节点和组件结构，新增复杂交互需人工开发。
- 默认发布只提交 `docs/`、`site/` 的指定网页文件和素材、三份公开 JSON、页面索引及连线清单。其他开发源码需经普通 Git 流程提交。完整设计稿、备份、数据库、依赖和凭据不随下载版分发。GitHub 版使用优化视频。不要在前端放入密码或未公开资料。
- 仓库已有其他版本时先获取最新版，核对合并团队修改后再发布。恢复时可以从历史设计副本重新发布，维护者也可以在独立 Git 克隆中撤销对应提交。旧站脚本 08 仅用于原 chatgpt.site 站点，不更新 GitHub Pages。

## 访客备用文件

用 03 同步设计到本机后双击 09，或运行 `npm run share`。打开「分享」下对应版本目录，发给访客「云构访客版.zip」。解压后在电脑浏览器中打开 Yungou.html。文件自带图文及演示视频，地图需联网。同目录中的「云构静态网站.zip」可单独用于静态托管。09 不会向任何平台上传文件。

## 本地开发

使用带 Zstandard 支持的 Node.js 22.15+。如果只有源码压缩包，解压后先执行 `npm ci`。Mac 桌面文件夹已放好该机依赖。

| 命令 | 用途 |
| --- | --- |
| `npm run studio` | 启动工作台、生成本机预览地址 |
| `npm run github:login` | 使用本人账号授权 GitHub CLI |
| `npm run publish:github` | 从最新完整副本更新 GitHub Pages |
| `npm run github:status` | 匿名检查 Pages 入口与版本 |
| `npm run check:online` | Chrome 检查实际公开站点与地图，需要联网 |
| `node tests/studio.mjs` | 工作台界面与操作权限检查 |
| `npm start` | 本机 HTTP 静态预览 |
| `npm run demo` | 连接本地 SQLite 只读演示接口 |
| `npm run sync` | 从设计稿目录最新完整 .fig 更新页面、素材、连线和示例数据 |
| `node scripts/server.mjs --watch` | 持续观察本地副本并刷新预览 |
| `npm run build` | 按现有数据和源码重新构建，无需 .fig |
| `npm run export:web` | 重建并导出独立静态站点，复用轻量视频，macOS 自动压缩新增视频 |
| `npm test` | 验证素材、导航、字段映射和 SQLite |
| `npm run check` | 通过本机 Chrome 验证桌面与移动页面及关键操作 |
| `npm run format` | 格式化可编辑源文件 |

## 代码位置

- `studio/` 保存工作台界面。`scripts/studio.mjs` 负责本机任务和预览，`github.mjs` 管理 Git 提交与发布，`pages.mjs` 生成网站文件，`network.mjs` 集中配置发布目标，`figma-cloud.mjs` 处理可选的云端文字同步。
- GitHub Pages 不运行数据库。生产环境需另行部署 HTTPS API，在 `site/config.js` 选择接口根地址，后端允许 `https://jarvis24ja.github.io` 来源。具体字段和错误处理见本机使用手册第 05 至 07 节。

- `src/main.js` 管理页面切换和缩放。`render.js` 渲染图层。`motion.js` 处理转场。`mobile.js` 处理小屏。
- `src/map.js`、`crafts.js`、`genes.js`、`chat.js` 分别管理地图、技艺和村落、基因库、问答。
- `site/config.js` 是生效中的运行时配置，构建会保留已有配置。`public/config.js` 是默认模板。请求集中在 `src/api.js`。
- `scripts/fig.mjs`、`compile.mjs`、`catalog.mjs` 和 `sync.mjs` 依次负责解析、图层转换、业务字段提取、保存与构建。
- `data/design.json`、`data/catalog.json` 是生成物。长期的本地内容更正放在 `data/overrides.json`。其对象键使用技艺、建筑、文献 id 或地区画板 frame。
- `site/media` 保存网站使用的素材，构建直接复用。请与源码一起保留。可使用独立导出目录发布。
- `scripts/server.mjs` 是本机预览服务器。`scripts/demo-db.mjs` 只提供开发用示例，不包含生产认证或管理写入接口。

所有画面和示例由用户提供的《建筑院设计》本地副本转换。地图运行库使用 [Leaflet](https://leafletjs.com/)，行政区划取自 [DataV](https://datav.aliyun.com/portal/school/atlas/area_selector)。在线底图使用 [OpenStreetMap](https://www.openstreetmap.org/copyright)，推广前请核对[瓦片使用规定](https://operations.osmfoundation.org/policies/tiles/)。图库、资料、数字指标和智能问答内容均需要业务团队复核。
