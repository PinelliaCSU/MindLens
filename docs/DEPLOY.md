# 托管、费用与公开访问核验

12 月 3 日中午更新了同一免费魔搭空间，最新公开修订和本次容器启动时间见[魔搭发布记录](MODELSCOPE.md)。当前通用 Node 源码包有 25 个文件、75,052 字节，SHA-256 为 `1d9059ed986bffab16b52a214955a1f513a507848619815f9b31b3fe3ab34120`。已检查 ZIP 完整性、逐文件与本地源码逐字节比对，另解压至空目录，离线按锁安装并完成生产构建。[下载源码包](../submission/mindlens-node.zip)

**正式部署已完成。** [魔搭公开体验页](https://modelscope.cn/studios/pinelliaZH/mindlens-coderunzh-47e657) 在北京时间 12 月 3 日 10:44 进入 Running。Next.js 容器托管在免费 2 vCPU、8 GB 创空间，评委无须本机启动服务。实测无代理、未登录的 Chrome 能提问、调整条件并查看站内来源。[发布配置与密钥检查](MODELSCOPE.md) · [直连验收](ACCEPTANCE.md)

## 魔搭国内站的选型与早期探针

10:29，同机无代理 Chrome 可打开魔搭国内站上官方教程引用的公开示例；随后使用本项目自己的创空间完成上述正式验收。[官方教程及示例](https://modelscope.cn/posts/434564)

官方支持 Docker、免费 CPU、运行环境变量和公开分享链接。免费资源闲置后会休眠，下一次访问可触发启动。Docker 部署要求关联已实名认证的阿里云账号。运行服务监听 `0.0.0.0:7860`，无需自购域名或维护服务器。已准备 `.env.modelscope.local` 作为仅供部署使用的本地授权入口，Git 忽略规则已验证。部署授权与已有的知乎服务端密钥用途不同。[赛事作品托管说明](https://www.modelscope.cn/posts/437204) · [账号绑定](https://www.modelscope.cn/docs/accounts/aliyun-binding-and-authorization) · [国内站授权入口](https://modelscope.cn/my/myaccesstoken)

北京时间 2026 年 12 月 3 日。Sites 已获得公开发布授权并设置生产环境 Secret，正式链接及全流程测试结果以验收记录为准。本文保留 AiWorks 的实测边界与 Vercel Hobby 的备用发布路径。两种托管方案均由平台运行服务端，无需自购域名、服务器或保持参赛者电脑开机。[验收记录](ACCEPTANCE.md) · [Vercel 部署方式](https://vercel.com/docs/projects/deploy-from-cli)

## 早期备用部署 · ChatGPT Sites

**[公开体验链接](https://mindlens-coderunzh.pinellia-tao-3286.chatgpt.site/)**。Site 已设置 Public，生产发布状态为 succeeded，部署版本 1，Secret 修订 1。托管运行时接收 `ZHIHU_ACCESS_SECRET`，界面、构建包与 Git 源码均无实值。发布源码提交 `0c421100b75d3b9378ea755e36f86ab35f1714d2`。正式版本使用平台 Worker，公开静态资源和服务端路由在同一域名提供；电脑上的两个 Next 进程停止后，公开案例和全部交互复查仍通过。

选择该平台的原因是当前账户已经具有公开发布和生产秘密存储权限。无需另设域名或领取 Vercel 登录授权。此次未开通任何付费项目。官方说明 Plus/Pro 当前包含 Sites 托管，Enterprise 当前免收托管费；构建与托管均受适用套餐限制。没有查得本项目的独立流量上限或账号账单金额。知乎接口用量另外在账号的自然日配额中计量。[Sites 费用与公开访问说明](https://help.openai.com/en/articles/20001339-creating-and-using-chatgpt-sites)

12 月 3 日 10:17 至 10:19，两次无登录 Chrome 公网实测完成输入、真实检索、实时分析、两种处境切换和来源抽屉。首页 HTTP 200，案例 API HTTP 200，包含两份真实回放。另一路无 Cookie 的 Node/curl 请求在 Cloudflare 香港边缘收到 HTTP 403，评委所在网络未做直接实测。全文访问另受知乎自身控制，本次外链请求返回 403；站内依据可查看。[完整验收](ACCEPTANCE.md)

## AiWorks 的实测边界

赛事 FAQ 推荐前端 + Node 且无数据库写入的作品使用 AiWorks。平台团队说明，预览网关会校验登录态，正式域名须经发布审核。项目广场同时支持提交站外已部署作品链接。[赛事官网数据](https://hackathon-s3.event.zhihu.com/api/content) · [项目广场](https://www.zhihu.com/project-square) · [腾讯云与知乎团队发布的架构说明](https://tcb.cloud.tencent.com.cn/blog/2026/11/17/zhihu-ai-works-cloudbase)

从官方创建入口读取当前分发的打包助手 **v1.2.2**。在独立临时目录建立最小 Node HTTP 服务，只做 `Boolean(process.env.ZHIHU_ACCESS_SECRET)` 检查，目录内没有凭证或 `.env`。执行官方 `scripts/inspect_node_project.py --root <探针目录> --output <探针目录>/_tmp/deploy-plan.json`。结果为 `Status: blocked`，诊断 `E_USER_ENVIRONMENT_VARIABLE_UNSUPPORTED`，定位 `server.js:4 (ZHIHU_ACCESS_SECRET)`。[官方打包助手 ZIP](https://zhstatic.zhihu.com/skill/application/9949-261123/zhihu-ai-works-deploy-helper_v1.2.2.zip)

该包的 `references/protocol.md` 仅允许启动脚本注入端口/主机变量，支持 Next.js SSR，但交付协议无法提供用户自定义运行时 Secret。把实值固化到代码包会暴露凭证，因此终止 AiWorks 源码上传路径。此次未取得该项目在 AiWorks 上的云端出站或匿名访问测量，也未查到创作者公开费用/算力表。打包器 SHA-256 为 `0D4C1C8220EC0B7AB4D8FA2D57E91541DBCCF152070EFBC47F4E50A581FA5634`。

腾讯 EdgeOne Pages 对平台赠送域名也有本项目遇到的限制。含大陆加速区域的预览链接有效期 3 小时，境外加速区域的默认域名在大陆网络返回 401。项目当前没有自有域名。[腾讯云默认域名访问规则](https://edgeone.cloud.tencent.com/pages/document/162936836982489088)

## Vercel 最小部署记录

10:02 在隔离目录将一个独立的 Node.js 22 HTTP 函数和一页静态 HTML 通过 Vercel CLI 68.3.0 实际部署。函数仅向固定的知乎公开搜索文档发出 GET，返回上游 HTTP 状态。探针无账号数据、无项目源码、无凭证，走独立的临时部署。[Vercel 临时部署](https://vercel.com/docs/deployments/deploy-without-logging-in)

| 检查 | 观察 |
| --- | --- |
| 本地构建探针 | Windows 用户态创建 builder 的符号链接得到 `EPERM`。改用官方 Build Output v3 打包同一探针并以 `--temporary --prebuilt` 交付；云端状态 READY。生产项目走 Vercel 的 Linux 远端构建。 |
| 匿名直接请求页面 | Node fetch，HTTP 200，读到预期页面标记。 |
| 匿名直接请求云函数 | GET /api/probe，HTTP 200，返回 `{"node":"22","publicZhihuStatus":200}`。说明云端 Node 运行且能向知乎建立 HTTPS 请求。 |
| 指定生产区域复测 | 10:07 在同一个探针重新部署，函数指定 hkg1。匿名调用 HTTP 200，返回 `{"region":"hkg1","node":"22","publicZhihuStatus":200}`。 |
| 同一分钟使用本机系统代理请求 | 首页及云函数均收到 Vercel HTTP 403，正文 Forbidden，边缘响应标记 hkg1。路径存在差异，原因未确认。 |
| 已测范围 | 上述测量仅涵盖无凭证探针。临时链接会过期，未写入提交字段。正式 Secret 注入、知乎账户调用、评委网络实际可用性均须单独核验。 |

10:06 从白名单脚本生成当时版本的 22 个文件，关闭网络安装依赖时使用本机 npm 缓存。独立发布目录没有 `.env`。`npm ci --offline --no-audit --no-fund` 与 `npm run build` 均退出 0，构建列出主页以及两个动态接口 `/api/analyze`、`/api/cases`。最新代码再次发布时重新生成白名单快照。

## 上一轮 Node 源码包验证

[下载 mindlens-node.zip](../submission/mindlens-node.zip)。25 个文件、73,666 字节，SHA-256 为 `CAC2EDFF474407E71686DC4D3B0AECB8387BEA3F7B9A37484B6C9FEDFE2D4014`。包含锁文件、Node 22 的 Next.js 路由、界面和两个回放案例。逐项检查 ZIP 条目、逐文件哈希对照最终源码。源码中的实际本地密钥比对未命中，包内未包含环境文件、测试、开发材料、视频或仓库元数据。

在另建干净目录解压后，在未提供服务端密钥的环境执行 `npm ci --offline --no-audit --no-fund`、`npm run build`，均退出 0。启动该构建的生产服务后，首页返回 HTTP 200，案例 API 返回两个案例，无密钥的实时请求得到明确的 `CONFIG` 错误。一般云环境可用 `npm ci`、`npm run build`、`npm start`，在托管平台单独注入生产 Secret。

## 用量

Hobby 免费，每月包含 100 GB Fast Data Transfer、100 万函数调用、4 小时 Active CPU 和 360 GB·h Provisioned Memory。一般达到用量上限后需等待额度恢复。Fluid Compute 下 Node 单次最长 300 秒、Hobby 单区域；本项目配置香港 hkg1 并为分析路由设定更短的超时。知乎搜索和直答按知乎账号独立计量。未购买套餐或充值。[Hobby 额度](https://vercel.com/docs/plans/hobby) · [函数用量与时长](https://vercel.com/docs/functions/limitations) · [区域设置](https://vercel.com/docs/functions/configuring-functions/region)

## 使用 Vercel 备用方案

1. 账号持有人可双击 `scripts/登录免费托管.cmd`。它检查现有会话，必要时使用 Vercel CLI 68.3.0 请求即时设备码并打开官方授权页。选择个人免费 Hobby，核对设备码并授权，等窗口显示登录成功。此时即可完成部署，无需发回密钥或设备码。[设备登录说明](https://vercel.com/docs/cli/login)
2. 工程负责人在项目根运行 `node scripts/stage-release.mjs`。脚本先检查真实密钥，再建立独立发布目录，仅复制应用源码、允许的运行资源、构建配置和 npm 锁文件。每次执行产生新目录。
3. 选定已确认是 Hobby 的个人空间，新建本项目专用的空项目。用 `vercel link --cwd <发布目录> --scope <个人空间> --project <新项目名> --yes` 连接。后续版本沿用已确认的项目 ID。
4. 为 **Production** 创建 `ZHIHU_ACCESS_SECRET`，类型选 **Secret**。负责人执行 `node scripts/set-production-secret.mjs <发布目录> <已核实的项目ID> <Vercel-CLI的JS入口>`。该脚本核对项目绑定，从本地配置读取值后经 stdin 传给 CLI，且不强制覆盖同名变量。账号本人也可在生产环境 Secret 表单填写。[生产环境 Secret 说明](https://vercel.com/docs/environment-variables/sensitive-environment-variables)
5. 运行 `vercel deploy --cwd <发布目录> --scope <个人空间> --prod --yes`，取 Vercel 分配的正式项目域名，在退出登录的浏览器验证。若要从该版本回退，选择同一项目已经验收的旧生产部署。
6. 用 `CHECK_URL` 指定正式生产域名，执行 `node scripts/browser-check.mjs --live`，选择新问题，观察真实观点、两种处境的证据差异和原始来源链接。另用空 Cookie、独立网络路径验证首页与 API。只有全流程通过后填入提交字段，并记录时间和域名。
