# Bookmark Plus

[English](README.md) · 中文

用 `Alt+Q` 打开 Chrome 扩展，保存当前网页，按标题、网址、分类和标签查找书签。界面支持 14 种语言。扩展有自己的书签库，不修改浏览器原生书签。

## 安装和升级

从 [Releases](https://github.com/shalom-lab/bookmark-plus/releases/latest) 下载并解压，在 `chrome://extensions/` 打开开发者模式，选择「加载已解压的扩展程序」并选中含 `manifest.json` 的目录。

**升级前先导出。** 在旧版「查询」页清空搜索和标签筛选，切到全部书签，全选并下载 JSON。使用原目录更新文件后，在扩展管理页点重新加载。不要先卸载扩展。不同目录加载的未打包扩展可能使用不同的存储空间。新版兼容旧版数字 ID、单键和分片同步数据。

## 日常使用

- **保存**会读取当前页面，支持 HTTP 和 HTTPS。可直接输入域名，回车或逗号添加标签，点击当前星级可清空评分。点分类旁的「+」新建并选中分类，已填写的内容会保留。
- **设置 → 分类管理** 每行一个分类，可一次粘贴多行。剪切粘贴或按 `Alt+↑/↓` 移动当前行或选中行。选好默认分类后点「保存」或按 `Ctrl+Enter`。空行和重复行会自动去掉，移除分类不会改变旧书签的归类。「从书签添加」可找回旧分类。
- **搜索**支持多个关键词同时匹配，标题匹配的结果排在前面。用 ↑ ↓ 选中，回车打开，Esc 清空筛选。点书签旁的彩色标签可直接筛选，多选标签时匹配其中任意一个。点分类栏右侧图标可跳到任意有书签的分类。列表每页 40 条。悬停或用键盘聚焦可编辑和删除。
- **部分导出**在搜索页勾选后出现。全选和反选作用于当前筛选结果的所有页。换关键词、标签或分类会清空选择。删除需要确认。
- **完整备份**在「设置 → 备份」点击「导出全部书签」，不受筛选影响。文件包含书签及其分类、评分、标签和创建时间，不包含访问令牌或偏好设置。
- **恢复**在设置中导入 JSON 数组或单条记录。每条至少要有非空 `title` 和有效 `url`。无效记录会跳过，同文件的相同网址以后者为准。与现有书签重合时会提示确认，取消则整次不导入。更新保留原 ID 和创建时间。

## 数据与同步

只申请 `storage` 和 `activeTab` 权限。保存先写 `chrome.storage.local`，再按 UTF-8 字节分片写入 `chrome.storage.sync`。同步区总容量约 100 KB，和语言、分类设置共享。出现「仅保存在本机」时先导出完整备份。下一次修改会在可用时重新尝试同步。

同步以完整列表和时间戳为单位。新版校验分片完整性，优先使用较新的完整快照。同步失败的本地修改遇到更新的远端版本时，会保留本机数据。不同设备同时编辑不会逐条自动合并，建议先分别导出，再手动导入需要的记录。

## 可选的 GitHub 备份

在「设置 → GitHub」填写仓库和个人访问令牌，建议用私有仓库并仅授予目标仓库 Contents 读写权限。保存新令牌或变更仓库时会检查仓库访问和账号写入权限。令牌的实际写入能力和分支保护规则以上传结果为准。只改目录时仅检查格式，允许留空或使用尚未创建的相对目录。

也可以事先在扩展页面的 `localStorage` 写入以下键。启动时直接读取，不自动联网验证。明文凭据请妥善保管。

| 键 | 用途 |
| --- | --- |
| `gh-bookmark-plus-repo` | 仓库，格式为 `owner/repo` |
| `gh-bookmark-plus-token` | GitHub 个人访问令牌 |
| `gh-bookmark-plus-path` | 可选目录，默认 `bookmarks` |

新版写入的凭据仅保存在本机。旧版同步配置仍可读取，重新保存时确认迁移会移除旧同步配置，其他设备需单独配置。清除设置不会删除仓库文件。手动备份将全部书签上传到仓库默认分支，确认前会显示路径和覆盖提示。公开仓库中的书签会公开，删除文件也可能保留提交历史。

## 自动发版与商店送审

运行 `npm run package` 可在本地生成 ZIP。在 [GitHub Actions](https://github.com/shalom-lab/bookmark-plus/actions/workflows/build.yml) 手动选择 `build` 只运行测试和打包。推送与 `manifest.json`、`package.json` 一致的标签（例如 `v1.2.3`）会测试解压后的 ZIP、创建 GitHub Release，再向 Chrome 商店提交同一个安装包。两个发布步骤会校验 SHA-256。送审失败不会删除 GitHub Release。

**一次性配置**　在[商店开发者后台](https://chrome.google.com/webstore/devconsole)创建条目并完成商店与隐私信息。按 [Chrome 商店 API 说明](https://developer.chrome.com/docs/webstore/using-api)启用 API，使用有发布权限的账号授予 `https://www.googleapis.com/auth/chromewebstore` 权限。在[当前仓库的 Actions Secrets](https://github.com/shalom-lab/bookmark-plus/settings/secrets/actions) 设置以下五项。只有送审步骤会使用这些值。

| Secret | 内容 |
| --- | --- |
| `CHROME_CLIENT_ID` | Google OAuth 客户端 ID |
| `CHROME_CLIENT_SECRET` | 与 ID 配套的客户端密钥 |
| `CHROME_REFRESH_TOKEN` | 由该客户端获得的发布账号刷新令牌 |
| `CHROME_EXTENSION_ID` | 商店条目 ID，使用开发者后台显示的 32 位 ID |
| `CHROME_PUBLISHER_ID` | 商店开发者后台中的发布者 ID |

**补交已发布的版本**　在 Actions → Bookmark Plus release → Run workflow 中选择 `main`，任务选 `chrome-review`，填写版本标签（例如 `v1.2.3`）。这一步会下载该 Release 中的 `bookmark-plus-1.2.3.zip` 并验证 GitHub 提供的摘要，无需重建或重复发版。若该版本已在审核或待发布，请直接查看商店后台。

默认采用[审核通过后暂存](https://developer.chrome.com/docs/webstore/api/reference/rest/v2/publishers.items/publish)，由发布者决定何时上线。可选仓库变量 `CWS_MODE` 设为 `off` 时停止标签触发的自动送审，设为 `auto` 时过审后自动上线。手动补交始终采用暂存模式。

图标源文件为 [logo.svg](logo.svg)。浏览器用的透明 PNG 位于 [public/icons](public/icons/)，商店用 [128 像素图标](public/icons/icon128.png)、[小宣传图](public/promo-small.png) 和 [横幅](public/promo-large.png)。

## 开发与验证

使用 Node.js 22.12+，在项目根目录执行以下命令。

```sh
npm ci
npm test
npm run build
npx playwright-core install chromium
npm run test:extension
npm run benchmark
```

加载 `dist/` 即可使用。已有测试用 Chromium 时可通过 `CHROMIUM_PATH` 指定可执行文件。浏览器测试使用临时配置和模拟书签。基准测试只测重复导入合并和反选算法，运行一次预热后取五次中位数。

`npm run dev` 用于网页预览，数据写入当前站点的 localStorage。`npm run dev:extension` 监听构建，使用扩展 API 时加载并重新加载 `dist/`。
