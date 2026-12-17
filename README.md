# Lanzou URL Parser

一个基于 Hono 的蓝奏云链接解析服务。

## 📋 项目简介

本项目提供了一个 API 服务，用于解析和获取蓝奏云（Lanzou）分享链接中的文件信息，包括文件名、大小、下载链接等。

## ✨ 主要功能

- **链接解析**：解析蓝奏云分享链接并获取文件信息
- **密码支持**：支持有密码的蓝奏云链接
- **重定向/JSON**：支持返回 JSON 或直接 302 重定向到下载链接
- **域名容错**：按可用镜像域名依次尝试，自动跟跳转、处理 `acw_sc__v2` 挑战与限流退避
- **结果缓存**：成功结果缓存 10 分钟（最多 500 条），同一链接并发请求合并为一次解析
- **速率限制**：按客户端 IP 限制（15 分钟内最多 300 个请求），被限流时返回统一 JSON 格式的 429
- **跨域支持**：支持 CORS 跨域请求
- **请求日志**：记录请求方法、脱敏后的路径/查询参数、状态码与耗时
- **健康检查**：`GET /health`

## 🚀 快速开始

### 前置要求

- Node.js 20+
- pnpm 10.33.0+

### 安装依赖

```bash
pnpm install
```

### 开发模式

```bash
pnpm run dev
```

服务会在 `http://localhost:1103` 启动。

### 构建项目

```bash
pnpm run build
```

### 生产模式

```bash
pnpm start
```

### 测试与代码检查

```bash
pnpm test
pnpm run lint
pnpm run format
```

## 📚 API 文档

### 获取文件信息

**端点：** `GET /lanzou/`（`/lanzou` 等价）

**查询参数：**

| 参数   | 类型   | 必需 | 说明                                                         |
| ------ | ------ | ---- | ------------------------------------------------------------ |
| `url`  | string | ✓    | 蓝奏云分享链接（不带协议也可以）                             |
| `pwd`  | string | ✗    | 分享密码（如果链接有密码）                                   |
| `type` | string | ✗    | 响应类型：`json`（默认）、`down` 或 `redirect`（后两者 302） |

**示例请求：**

```bash
# 获取文件信息（JSON 格式）
curl "http://localhost:1103/lanzou/?url=https://www.lanzoux.com/xxx"

# 带密码的请求
curl "http://localhost:1103/lanzou/?url=https://www.lanzoux.com/xxx&pwd=1234"

# 重定向到下载链接
curl "http://localhost:1103/lanzou/?url=https://www.lanzoux.com/xxx&type=down"

# 健康检查
curl "http://localhost:1103/health"
```

**响应示例：**

```json
{
  "code": 0,
  "msg": "解析成功",
  "data": {
    "name": "example.zip",
    "filesize": "1.2 MB",
    "downUrl": "https://..."
  }
}
```

`type=down` 或 `type=redirect` 时响应为 `302`，`Location` 为最终下载地址。

**错误响应：**

业务失败仍返回 HTTP `200`，通过 `code` 表达语义：

```json
{
  "code": 1,
  "msg": "解析失败"
}
```

触发 IP 限流时返回 HTTP `429`：

```json
{
  "code": 429,
  "msg": "请求过于频繁，请稍后再试"
}
```

## ⚙️ 配置说明

配置位于 [src/config/config.ts](src/config/config.ts)：

- **PORT**：服务监听端口，可用同名环境变量覆盖（默认：1103）
- **rateLimit**：速率限制配置
  - `windowMs`：时间窗口（15 分钟）
  - `limit`：时间窗口内最大请求数（300）
  - 客户端 IP 从 TCP 连接地址获取（不信任转发头，防止伪造绕过限流）

解析蓝奏云时的内部限速（不在配置项中）：所有上游请求共用 15 次/10 秒、最小间隔 600ms 的滑动窗口；命中上游 409/429 时域名冷却 60 秒并切换其它镜像域名，临时错误自动指数退避重试。

## 📁 项目结构

```
├── src/
│   ├── app.ts                              # 主应用文件（日志、CORS、限流、健康检查、优雅退出）
│   ├── config/
│   │   └── config.ts                       # 配置
│   ├── routes/
│   │   └── lanzou.ts                       # 蓝奏云 API 路由（缓存 + 并发合并）
│   └── utils/
│       ├── types.ts                        # 类型定义
│       ├── cache.ts                        # 有容量上限的 TTL 缓存
│       ├── clientIp.ts                     # 客户端 IP 提取
│       ├── error.ts                        # 异常信息提取
│       ├── redactUrl.ts                    # 日志 URL 脱敏
│       ├── lanzou/
│       │   ├── antiAcwScV2.ts              # acw_sc__v2 反爬虫处理
│       │   ├── cookieJar.ts                # 按域名隔离的 Cookie 合并
│       │   ├── delay.ts                    # sleep
│       │   ├── hostState.ts                # 镜像域名优先/冷却状态
│       │   ├── lanzouHttpClient.ts         # HTTP 客户端、重定向跟随、直链解析
│       │   ├── lanzouParser.ts             # 分享页解析
│       │   ├── rateLimiter.ts              # 上游请求滑动窗口限速
│       │   ├── retry.ts                    # 临时错误/限流重试
│       │   └── shareUrl.ts                 # 分享链接校验与域名重挂
│       └── reply/
│           └── reply.ts                    # 响应格式化
├── test/                                   # node:test + tsx 单元测试
├── package.json
├── tsconfig.json
└── README.md
```

## 🛠️ 使用的技术栈

- **框架**：Hono
- **语言**：TypeScript
- **HTTP 客户端**：Axios
- **日志**：dayjs + 控制台输出
- **跨域**：CORS
- **速率限制**：hono-rate-limiter
- **HTML 解析**：cheerio
- **时间处理**：dayjs

## 📝 脚本命令

| 命令            | 说明                                      |
| --------------- | ----------------------------------------- |
| `pnpm dev`      | 使用 tsx 开发模式运行                     |
| `pnpm build`    | 将 TypeScript 编译为 JavaScript           |
| `pnpm start`    | 编译并运行生产版本                        |
| `pnpm test`     | 使用 node:test 运行单元测试               |
| `pnpm lint`     | 使用 oxlint 检查代码                      |
| `pnpm format`   | 使用 Prettier 格式化 `src/` 与 `test/`    |

## ⚠️ 注意事项

- 请遵守蓝奏云的使用条款和协议
- 合理使用 API，避免对服务器造成压力
- 若遇到频繁被限制，可根据需要调整速率限制配置
- 某些蓝奏云链接可能需要特殊的 User-Agent 或其他请求头

## 🙏 致谢

- [hanximeng/LanzouAPI](https://github.com/hanximeng/LanzouAPI)（MIT）：CDN 直链解析参考了该实现——对 `/file/` 跳转地址先解开阿里云 ESA 挑战页（`var arg1` → `acw_sc__v2`），再取 302 响应里的 `Location` 作为最终直链，全程不跟随跳转。

同系列实现：[lanzou-url-parser](https://github.com/WhY15w/lanzou-url-parser)（Next.js 版）、[lanzou-url-parser-nuxt](https://github.com/WhY15w/lanzou-url-parser-nuxt)（Nuxt 版）。

## 📄 许可证

MIT License

## 🤝 贡献

欢迎提交 Issue 和 Pull Request！
