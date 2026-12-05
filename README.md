# 见异 MindLens

![见异 MindLens 项目封面，展示毕业案例中的条件选择和判断变化。](submission/cover.png)

一个中文观点探索工作台。输入一个有取舍的问题，沿着检索摘要比较不同建议，再改变自身条件，查看哪条建议的依据更贴近眼前处境。每个观点都保留通往材料的入口。

[在线播放 96 秒中文演示](https://pinelliacsu.github.io/MindLens/) · [详细项目介绍](submission/project-introduction.md) · [计划书 PDF](submission/product-plan.pdf) · [提交封面](submission/cover.png) · [项目图标](submission/icon.png)

**[见异 MindLens · 魔搭公开创空间](https://modelscope.cn/studios/pinelliaZH/mindlens-coderunzh-47e657)**。2026 年 12 月 3 日，禁用代理、未登录的 Chrome 从该地址提交新问题并完成实时分析、条件调整和站内证据查看。知乎原页在本次匿名访问中返回 HTTP 403。

## 本地运行

使用 Node.js 22 LTS（开发环境为 22.22.0）与 npm，在仓库目录执行：

```sh
npm ci
npm run build
npm start
```

默认地址为 http://localhost:3000 。开发模式使用 `npm run dev`。新环境可按 `.env.example` 创建 `.env`。已有配置请保留。

| 服务端环境变量 | 用途 |
| --- | --- |
| `ZHIHU_ACCESS_SECRET` | 知乎开放平台 Bearer 凭证，供服务端查询本日额度、检索摘要和调用直答。 |

评委通过网站使用项目，不需要提供密钥。部署前将变量放入平台的生产环境秘密存储。获取或管理凭证见[知乎数据开放平台](https://developer.zhihu.com/profile)。

## 使用与材料范围

首页可直接打开“毕业拿到工作机会，该接下这份工作，还是继续读研？”的真实案例。案例从招聘明确要求硕士开始。改选只知道招聘看重项目经验，就能看到应向用人方核实的具体问题，并从同一条建议打开知乎答主的依据。编程案例和自行提问入口也在首页。[毕业案例实际界面](submission/screenshots/decision-switch.png)

- **实时分析**会检索当前问题，整理能在材料中找到依据的观点。返回的来源保留标题、获取时间和原始 URL。搜索提供的是摘要。
- **缓存分析**使用服务端暂存的同题结果，时间以界面显示为准。
- **真实案例回放**使用先前取得、复核过的材料。展示保留的项目转述与来源链接。用户可主动发起实时检索。
- **模拟示例**使用项目编写的两段读书笔记材料，供体验操作。没有对应的知乎作者或原文链接。

打开有依据的观点，比较不同处境的适用性，再点依据核对。选择条件只影响系统对参考价值的判断。对任何没有直接证据的变化，应当保留“暂不能判断”。实时失败时页面给出原因和重试入口。若检索已完成而直答整理失败，还可以展开这次取得的实际摘要，核对作者和来源。

## 开发验证

```sh
npm run typecheck
npm test
npm run check:secrets
```

生产服务启动后，可用 Chrome 执行 `node scripts/browser-check.mjs`。加 `--live` 会发起一次真实新问题分析并消耗知乎调用额度；加 `--capture` 会写入提交用截图。`CHECK_URL` 可指定公网地址，`CHECK_QUESTION` 可更换新问题。验收报告记录实际使用的命令和结果。

加 `--recovery` 会在独立浏览器会话中截获测试请求，复核错题、残缺数据、实时重试与等待超时。公开站的核验采用未登录、禁用代理的 Chrome，覆盖桌面与手机尺寸。

项目使用 Next.js App Router 与 React，服务端使用 Node.js。依赖版本由 `package-lock.json` 锁定。浏览器只连接同源的分析与案例路由。

正式服务运行在魔搭国内站的免费 Docker 创空间。平台托管 Node 服务，知乎凭证通过服务端 Secret 注入。发布和复核步骤见[魔搭部署说明](docs/MODELSCOPE.md)。

- [部署与费用核验](docs/DEPLOY.md)
- [知乎接口与内容质量核验](docs/API-VERIFICATION.md)
- [产品取舍与开发记录](docs/DECISIONS.md)
- [验收记录](docs/ACCEPTANCE.md)
- [提交材料](submission/FINAL_CHECKLIST.md)
