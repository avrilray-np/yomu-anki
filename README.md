# 読ム词（YomuAnki）

面向**读日语小说**场景的手机端优先 PWA 生词本与 Anki 卡片复习应用，基于 **Cloudflare Workers + Static Assets + D1** 同域全栈部署。

## 核心产品规则（已确认偏好）

1. **运行与部署形态**：Cloudflare Workers + Workers Static Assets 托管 Vite React PWA 前端静态资源与同域 `/api/*` 同步接口；支持手机浏览器“添加到主屏幕”离线使用。
2. **查词与分词**：
   - 默认使用内置离线日汉词典 `public/dict/jmdict-zh.json`（22,559 条常见日汉词汇，展示**假名注音 + 词性 + 中文释义**）。
   - 支持**粘贴日语小说原文**：内置轻量日语分词与自动变形还原（如 `歩いていた` → `歩く`、`食べさせられた` → `食べる`），未命中词典时回退到 `Intl.Segmenter` 并支持通过 **AI 语境解析**补充。
   - **单词查词交互**：弹窗保存词条后自动清空搜索框，首页持久化展示最近 30 条查询记录卡片（含实时收录状态）。
3. **二次编辑与卡片字段**：
   - 收录前及收录后均支持二次编辑中文释义，另设**个人备注**字段用于记录小说原句、语境与心得（支持一键带入当前句子到备注）。
4. **多词库与全局收录状态**：
   - 支持按主题新建/编辑/删除多个词库（支持一词属于多个词库）。
   - 查询与小说分词高亮按**全局状态**判断：任一词库收录过即标记为「已收录」并显示所属词库；未收录的词条可点击收录。
5. **应用内 Anki 复习**：
   - 自带基于 SM-2 的间隔重复卡片复习（正面可选显示/隐藏假名 + 日语朗读，翻面查看释义与个人备注，提供「忘记 / 模糊 / 认识 / 简单」四档评分）。
6. **数据存储与云端同步**：
   - **本地优先 + Cloudflare D1 云同步**：平时读写本地 IndexedDB；设置页填写个人同步口令（对应 Worker Secret `SYNC_TOKEN`）后，自动/手动同步词库、生词卡片、删除标记、最近 30 条查询记录及非敏感基础偏好（默认词库、复习假名开关）。
   - **隐私边界**：AI API Key 与同步口令仅保存在本机浏览器，不写入云端 D1。
   - 保留 JSON / CSV 本地导出与备份恢复。

## 目录结构

```text
cloudflare.config.ts         # Cloudflare Workers + Static Assets + D1 + Secret 配置
migrations/
  0001_init.sql              # Cloudflare D1 建表 SQL
worker/
  index.ts                   # Worker API（/api/health, /api/sync, SYNC_TOKEN 鉴权, LWW 合并）
public/
  dict/jmdict-zh.json        # 离线精简日汉词库（22,559 词条）
  icon.svg                   # PWA 图标
src/
  App.tsx                    # 主框架、自动同步调度与底部四栏导航
  types/index.ts             # VocabCard, Deck, LookupHistoryItem, AppSettings 等类型
  lib/
    dictionary.ts            # 离线词典加载、索引与前缀/变形检索
    japanese.ts              # 日语变形还原 (deinflect) 与小说段落分词 (tokenizeNovelText)
    lookupHistory.ts         # 最近 30 条查询记录去重与上限管理
    aiLookup.ts              # 可选 OpenAI 兼容接口的 AI 语境查词
    db.ts                    # IndexedDB 读写与 JSON/CSV 导出
    cloudflareSync.ts        # Cloudflare /api/sync 双向合并与并发安全本地落库
    srs.ts                   # SM-2 间隔重复算法
    speech.ts                # Web Speech API 日语朗读
  components/
    LookupView.tsx           # 单词查词、最近 30 条卡片与小说原文分词交互
    WordModal.tsx            # 词汇查看、二次编辑释义、备注与多词库勾选/新建
    DecksView.tsx            # 主题词库列表与词库内单词管理
    ReviewView.tsx           # Anki 卡片复习界面
    SettingsView.tsx         # Cloudflare 同步口令、AI 接口配置与 JSON/CSV 备份
```

## 本地开发与 Cloudflare 部署

```bash
# 本地全栈联调（Vite + Workers + 本地 D1 模拟，可在 .dev.vars 临时写 SYNC_TOKEN=...）
npm run cf:dev

# 类型检查并构建 Cloudflare Workers 与静态资源产物
npm run build

# 登录 Cloudflare 后部署上线
npx cf auth login
npx cf deploy

# 为生产 Worker 设置个人同步口令（用于手机与电脑同步鉴权）
npx wrangler secret put SYNC_TOKEN --name yomu-anki
```
