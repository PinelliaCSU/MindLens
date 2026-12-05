# 魔搭国内站托管

## 毕业选择主演示版本

12:16 在原空间更新“本次未核对出可切换条件”的提示，并删除可能把系统漏检归咎于材料的通用说明。最终公开源码修订为 `2057eab8c4459ea048d72e9c8f5190f2e1b13590`。匿名 Git 获取后对照上一公开修订，仅两份运行文件有差异，二者均与本地内容一致。12:16:59 平台报告构建成功；在平台完成容器替换之前，有一次从作品页等待案例入口达到浏览器 120 秒上限。12:20:24 再次观测到 Running，硬件保持原免费规格。该时段属于重新发布，不代表自然休眠的等待时间。

12 月 3 日 12:09:38 启动同址免费发布。12:09:50 平台进入构建，12:10:48 观测到 Deploying，12:11:20 观测到 Running，12:11:22 匿名浏览器已从作品页读到新版毕业案例。单独用普通 HTTP 客户端访问平台运行域的请求返回 403，实际验收走评委使用的公开作品页和嵌入的应用。公开修订为 `6c6d0616c159344874a195fa310af0c50a233007`。[正式入口](https://modelscope.cn/studios/pinelliaZH/mindlens-coderunzh-47e657) · [匿名浏览器实测](ACCEPTANCE.md)

MindLens 使用 Docker 创空间，容器监听 `0.0.0.0:7860`。代码由魔搭托管，平台提供 HTTPS 地址与运行时密文。账号拥有者已授权创建本项目专用创空间。[项目详情及体验入口](https://modelscope.cn/studios/pinelliaZH/mindlens-coderunzh-47e657) · [Docker 创空间说明](https://www.modelscope.cn/docs/studios/docker)

## 资源和账号

2026 年 12 月 3 日北京时间 10:41，创建前查询硬件接口，确认 `platform/2v-cpu-8g-mem` 支持 Docker、`resource_type=free`。创建后再次读取本空间的部署规格，得到同一结果。此版本仅在上述免费 CPU 规格下部署。平台免费算力可能休眠，有访问时须等待唤醒；未取得服务时长或并发保证。知乎接口仍使用独立的知乎账号配额。[实时硬件目录](https://www.modelscope.cn/openapi/v1/studios/hardware?sdk_type=docker) · [资源说明](https://modelscope.cn/posts/1409)

Docker 空间要求国内站魔搭账号绑定经实名的阿里云账号，并使用可写入创空间的授权。受 Git 忽略规则保护的本地凭证配置 `.env.modelscope.local` 仅用于发布，变量名 `MODELSCOPE_API_TOKEN`。知乎 `ZHIHU_ACCESS_SECRET` 由服务端从运行时 Secret 读取。[绑定说明](https://www.modelscope.cn/docs/accounts/aliyun-binding-and-authorization) · [本账号访问令牌](https://modelscope.cn/my/myaccesstoken)

## 发布与检查

- `py -3 deployment/modelscope/release.py stage` 生成独立的白名单目录，并检查本地配置与发布源文件中的秘密匹配。Docker 构建采用 Node 22 的指定镜像摘要，生成 Next.js standalone 产物，以普通用户启动。
- `py -3 deployment/modelscope/release.py deploy` 使用本机 `modelscope_hub==0.1.7` 和 Python dotenv。它核对账号、免费规格和项目绑定，通过平台的密文接口配置已有知乎凭证，并把限定文件传到本项目。原始令牌不会进入命令参数或 Git 地址。同名平台密文已存在时保留。
- `py -3 deployment/modelscope/release.py status` 仅返回公开状态、计算规格和应用 Host。本机绑定保存在 Git 忽略的 `.local/modelscope-project.json`。[官方 SDK](https://github.com/modelscope/modelscope_hub)

公开创空间的「文件」标签允许访客读取上传文件。首版上传 23 个文件，包含应用必要源码、两个回放案例、依赖锁、框架配置、Dockerfile 和创空间说明。任务书、参赛材料、开发日志和本地密钥文件均未进入上传集。两项本地真实密钥均用于发布前泄漏扫描，未检出匹配。魔搭账号 Token 不会注入应用容器。

平台给出的 Host 为 `https://pinelliazh-mindlens-coderunzh-47e657.ms.show`。访客使用浏览器打开项目详情页，应用由页面内的创空间框架载入。部分命令行客户端会收到平台要求使用专用 API 地址的 403，参赛测试应实际操作公开页面内的应用。[匿名全流程验收](ACCEPTANCE.md)

## 本项目发布记录

12 月 3 日 10:41 上传 23 个文件并请求云端构建。运行日志随后显示 Next.js 已监听 7860。10:44，魔搭返回公开状态和容器状态均为 Running。匿名 Node HTTPS 客户端取到 MindLens 首页和两个回放案例，均为 HTTP 200。未使用本机开发服务器。

匿名 Git 克隆核对得到上述 23 个文件及平台生成的 `.gitattributes`。平台密文名称列表仅含知乎凭证。对当时取得的 237 条构建日志和 25 条运行日志检查两项本地实际密钥、URL 编码和 Base64 形式，命中数为零。公开页面是否能从评委网络完成实时提问，另以浏览器的全流程验收记录为准。

## 12 月 3 日 11:27 的同址更新

继续使用原公开 Docker 空间和免费 2 核、8 GB 配置，保留已配置的知乎服务端 Secret。11:27 匿名访问应用 Host 得到 HTTP 200，页面返回的 Next.js 构建标识从 `LAfFebbPnOTmYiCTCEk9g` 切换到 `y-GXIxqpukgkY1GL3X5Dl`。随后平台确认容器处于 Running 状态。[公开体验入口](https://modelscope.cn/studios/pinelliaZH/mindlens-coderunzh-47e657)

匿名克隆确认公开修订为 `669ea8b21082c940d9fc7fc3e2e79eee9a62428c`。本次发布 25 个运行文件，其中 22 个与白名单目录逐字节一致，3 个 TypeScript 文件只存在 Git 的 CRLF/LF 换行差异。远端另含平台维护的 `.gitattributes`。新增的 `lib/grounding.ts` 与本地冻结版本一致。

11:28 完成上述版本测试后，分别检查当时取得的 242 条构建日志和 123 条运行日志，对两项本地凭据的原值、URL 编码与 Base64 形式均为零命中。运行日志里有 1 次程序预定义的模型校验类别 `review-fields`。线上实际提问、证据与局限详见[验收记录](ACCEPTANCE.md)。

## 12 月 3 日 11:35 的审核修复

在同一个免费 Docker 空间更新审核逻辑。发布目录仍为 25 个运行文件，其中 1 个文件有内容变化。匿名克隆核对公开修订 `ca42d8ad146bbfca0e5ab3b269acc852070d6c4d`，与本地发布内容一致，3 个文本文件仅有换行格式差异。11:35:46 匿名请求返回 HTTP 200，读取到页面构建标识 `yJl2SUDgn26K66WfJyKvi`，确认替换上一版 `y-GXIxqpukgkY1GL3X5Dl`。11:36 平台返回 Running，规格为免费 2 核、8 GB。[公开体验入口](https://modelscope.cn/studios/pinelliaZH/mindlens-coderunzh-47e657)

11:38:13 最后一轮公网复测结束后，对新容器的 262 条构建日志、160 条运行日志分别扫描本地两项实际凭据及 URL 编码、Base64 形式，匹配数均为 0。160 条运行日志中的固定模型字段拒绝诊断计数为 0。各道问题的实际返回、一次上游额度响应及间隔后复测的结果见[验收记录](ACCEPTANCE.md)。
