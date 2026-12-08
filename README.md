# 読ム词（YomuAnki）

面向**读日语小说**场景的手机端优先纯前端 PWA 生词本与 Anki 卡片复习应用（零自建后端）。

## 核心产品规则（已确认偏好）

1. **运行形态**：纯前端静态网页 / PWA（`vite-plugin-pwa`），可部署到静态托管并在手机“添加到主屏幕”离线使用，不依赖电脑开机。
2. **查词与分词**：
   - 默认使用内置离线日汉词典 `public/dict/jmdict-zh.json`（22,559 条常见日汉词汇，展示**假名注音 + 词性 + 中文释义**）。
   - 支持**粘贴日语小说原文**：内置轻量日语分词与自动变形还原（如 `歩いていた` → `歩く`、`食べさせられた` → `食べる`），未命中词典时回退到 `Intl.Segmenter` 并支持通过 **AI 语境解析**补充。
3. **二次编辑与卡片字段**：
   - 收录前及收录后均支持二次编辑中文释义，另设**个人备注**字段用于记录小说原句、语境与心得（支持一键带入当前句子到备注）。
4. **多词库与全局收录状态**：
   - 支持按主题新建/编辑/删除多个词库（支持一词属于多个词库）。
   - 查询与小说分词高亮按**全局状态**判断：任一词库收录过即标记为「已收录」并显示所属词库；未收录的词条可点击收录。
5. **应用内 Anki 复习**：
   - 自带基于 SM-2 的间隔重复卡片复习（正面可选显示/隐藏假名 + 日语朗读，翻面查看释义与个人备注，提供「忘记 / 模糊 / 认识 / 简单」四档评分）。
6. **数据存储与同步**：
   - **本地优先**：使用浏览器 IndexedDB 持久化，支持 JSON / CSV 导入导出备份。
   - **可选云同步**：设置页可填入个人 Supabase Project URL 与 Anon Key（内置建表 SQL），实现多设备双向合并同步。

## 目录结构

```text
public/
  dict/jmdict-zh.json        # 离线精简日汉词库（22,559 词条）
  icon.svg                   # PWA 图标
src/
  App.tsx                    # 主框架与底部四栏导航（查词 / 词库 / 复习 / 设置）
  types/index.ts             # VocabCard, Deck, DictEntry, AppSettings 等类型定义
  lib/
    dictionary.ts            # 离线词典加载、索引与前缀/变形检索
    japanese.ts              # 日语变形还原 (deinflect) 与小说段落分词 (tokenizeNovelText)
    aiLookup.ts              # 可选 OpenAI 兼容接口的 AI 语境查词
    db.ts                    # IndexedDB 读写与 JSON/CSV 导出
    supabaseSync.ts          # Supabase 建表 SQL 与 Last-Write-Wins 双向同步
    srs.ts                   # SM-2 间隔重复算法
    speech.ts                # Web Speech API 日语朗读
  components/
    LookupView.tsx           # 单词查词 + 粘贴小说原文分词交互
    WordModal.tsx            # 词汇查看、二次编辑释义、备注与多词库勾选/新建
    DecksView.tsx            # 主题词库列表与词库内单词管理
    ReviewView.tsx           # Anki 卡片复习界面
    SettingsView.tsx         # Supabase 同步、AI 接口配置与 JSON/CSV 备份
```

## 本地开发与构建

```bash
# 启动开发服务器（局域网手机调试可加 --host）
npm run dev

# 类型检查并构建生产静态文件（输出至 dist/）
npm run build

# 本地预览生产构建与 PWA
npm run preview -- --host
```
