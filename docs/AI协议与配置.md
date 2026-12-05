# AI 协议与配置

## 原则
1. **AI 负责"说"和"理解"，引擎负责"算"。** 所有数字（价格、销量、成本、效果）都来自引擎。AI 的输出要先经过 Schema 约束，再经过引擎校验，才会影响游戏。
2. **密钥只在服务端。** 浏览器只访问自己的 `/api/ai`。服务端用环境变量里的 `ANTHROPIC_API_KEY` 调用 Claude，前端代码、仓库和日志都不含密钥。
3. **任何 AI 调用失败都不卡游戏。** 超时（客户端 25 秒，服务端 20 秒）、上游报错、Schema 不符、校验不过、预算用完，都会降级到本地模拟，界面标注"AI超时·本地兜底"。
4. **不冒充。** 每句 AI 或本地生成的话都带来源标签：`AI` / `本地模拟` / `AI超时·本地兜底`。没有 AI 时，标题页明确写着"本地模拟模式"。

## 架构
```
浏览器 public/js/ai/client.js
  ask(task, payload, localFn, validate)
    ├─ 本地模式 → localFn()（public/js/ai/local.js）           source: 'local'
    └─ AI 模式 → POST /api/ai {task, payload, sessionId}
         server/server.js → callClaude(task)
           system + user（server/prompts.js 的 TASKS[task]）
           output_config.format = { type: 'json_schema', schema }   ← 结构化输出
           output_config.effort = AI_EFFORT（默认 low）
           （默认经 beta 接口开启服务端备用模型兜底，AI_FALLBACKS=0 可关闭）
         ← JSON → validate(data)（前端）→ 引擎校验 → 使用                source: 'ai'
         失败/超时/校验不过 → localFn()                               source: 'local-fallback'
```

## 六类任务（`server/prompts.js`）
| 任务 | 何时调用 | 输入（全部由引擎提供） | 输出 Schema | 引擎侧校验 |
|---|---|---|---|---|
| `npc_open` | 熟客来访 | 角色设定、记忆（最近 6 条）、今天的真实体验（心情 + 事实）、想提的请求 | `{line}` | 长度 1–200；请求内容由引擎决定，AI 只负责换个说法 |
| `npc_reply` | 玩家自由回复熟客 | 角色、记忆、请求、固定选项、玩家原话、积木目录、当前价格 | `{mappedOption, hasCustom, custom{title, promiseText, components[], minQuality, maxPrice, onlyThisCustomer}, npcReply, clarify}` | `mappedOption` 必须是合法选项；`custom` 要经 `compileProposal` 编译（白名单积木，档位换算成本）；编译失败就不生效 |
| `creative` | 经营创意 | 点子原文、经营现状、附近隐藏客群、积木目录 | `{understood, clarify, refuse, title, summary, components[], duration, risks[], prerequisites[], flavor}` | 积木类型必须在白名单里；隐藏客群 id 必须是这条街真实存在的；成本和效果由引擎计算并展示期望值对比，玩家确认后才生效 |
| `consultant` | 实哥直播（开局、营业期、事件） | 引擎诊断（事实、问题、结论）、事件背景、之前的对话、玩家提问 | `{lines[], danmaku[], suggestions[]}` | `validateNumbers`：台词、建议、弹幕里每个数字都必须在事实里出现（允许四舍五入），否则过滤，全被过滤时退回本地台词 |
| `rival` | 每晚，受冲击最大的一位对手 | 对手性格、近 4 天经营、局面、合法行动列表、规则引擎的默认选择 | `{actionId, reason, publicLine}` | `actionId` 必须在合法行动里，否则用规则决策 |
| `ending` | 结局 | 结算数据、称号、关键事件 | `{verdict, highlight}` | 无数字生成；只用于点评文字 |

所有 Schema 的字段都是 required，并且 `additionalProperties: false`。

## 配置（服务端环境变量）
| 变量 | 默认值 | 说明 |
|---|---|---|
| `ANTHROPIC_API_KEY` | — | 不设则只有本地模拟 |
| `AI_MODEL` | `claude-opus-5-5` | 模型 |
| `AI_EFFORT` | `low` | 推理力度：对白类任务用 `low` 足够，延迟和成本更低 |
| `AI_BUDGET_PER_SESSION` | `80` | 每局调用上限（按 种子 + 会话 计），超出后返回 429，前端改用本地模拟 |
| `AI_TIMEOUT_MS` | `20000` | 服务端单次超时（SDK 内部最多重试 1 次） |
| `AI_FALLBACKS` | 开启 | 模型拒答时由服务端切换备用模型；设为 `0` 关闭 |
| `AI_DISABLED` | — | 设为 `1` 时，即使有密钥也禁用 |

## 调用频率与成本估算
一局 30 天，AI 模式下的典型调用次数：
- 熟客开场：约 15–20 次
- 熟客自由回复：0–5 次
- 创意：1–5 次
- 实哥：约 5–10 次（含提问）
- 对手：约 25 次（每晚最多 1 次）
- 结局：1 次

合计约 50–70 次，默认预算上限 80 次。使用 Mock 跑完一局 UI 时，服务端日志记录约 50 次调用。真实 token 用量需要配置密钥后才能统计。

## 日志
`ai-calls.log`（JSON Lines，已被 git 忽略）每次调用记录一行：时间、会话、任务、耗时、模型、输入和输出 token，或错误信息。不记录密钥。

## 验证状态
- ✅ **管线已验证**（`tests/ai-pipeline.test.js`，本地假 Messages API）：
  - 六个任务的请求里都带 `output_config.format` 的 JSON Schema 和 effort，回复能被解析。
  - 密钥只出现在服务端发往 API 的请求头里，不出现在 `/api/status` 的返回里。
  - 预算用完返回 429；上游出错时返回错误并触发前端兜底；没有密钥时 `/api/ai` 返回 503。
  - 在浏览器里用 Mock 跑完整局：来源标签显示 AI；含编造数字的实哥台词被过滤（"已过滤 1 句"）。
- ❌ **真实模型未验证**：开发环境没有可用的 API 密钥。以下各项需要配置密钥后人工试玩确认：
  - 台词质量
  - 人设一致性
  - Schema 遵循率
  - 实际延迟和 token 成本
  - 创意翻译的准确度
  - 对手 AI 决策的合理性
