import type { AppSettings, DictEntry } from '../types';

export interface NovelAnalysisKeyPoint {
  term: string;
  reading?: string;
  explanation: string;
}

export interface NovelAnalysisResult {
  translation: string;
  breakdown: NovelAnalysisKeyPoint[];
  nuance?: string;
}

function formatAiHttpError(status: number, rawBody: string): string {
  let detail = '';
  let code = '';

  try {
    const parsed = JSON.parse(rawBody) as {
      error?: { message?: unknown; code?: unknown; type?: unknown } | string;
      message?: unknown;
      detail?: unknown;
    } | null;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      if (typeof parsed.error === 'string') {
        detail = parsed.error.trim();
      } else {
        const errObj =
          parsed.error && typeof parsed.error === 'object'
            ? (parsed.error as Record<string, unknown>)
            : null;
        detail = readStringField(errObj?.message ?? parsed.message ?? parsed.detail);
        code = `${readStringField(errObj?.code)} ${readStringField(errObj?.type)}`.trim();
      }
    }
  } catch {
    detail = rawBody.trim();
  }

  const combined = `${code} ${detail}`;
  if (
    status === 401 ||
    /authentication|invalid_api_key|incorrect api key|invalid api.?key|api key not valid|unauthorized/i.test(
      combined
    )
  ) {
    return 'AI 密钥无效或与当前接口不匹配，请到「设置」核对 API Key';
  }
  if (
    status === 402 ||
    /insufficient_quota|insufficient balance|insufficient_balance|quota|billing|payment required/i.test(
      combined
    )
  ) {
    return 'AI 账户余额或额度不足，请充值后再试';
  }
  if (
    status === 403 ||
    /permission|forbidden|country|region|access denied/i.test(combined)
  ) {
    return 'AI 接口拒绝访问，请检查密钥权限或网络地区限制';
  }
  if (
    status === 404 ||
    /model_not_found|model.*not found|does not exist|not found/i.test(combined)
  ) {
    return '找不到指定的 AI 模型或接口地址有误，请到「设置」检查';
  }
  if (status === 429 || /rate_limit|too many requests/i.test(combined)) {
    return 'AI 请求太快了，请稍等几秒再试';
  }
  if (status >= 500) {
    return 'AI 服务暂时不可用，请稍后重试';
  }

  return detail
    ? `AI 请求失败 (${status})：${detail.slice(0, 100)}`
    : `AI 请求失败 (${status})`;
}

async function callAiChatCompletion(
  systemPrompt: string,
  userPrompt: string,
  settings: AppSettings
): Promise<string> {
  if (!settings.aiApiKey.trim()) {
    throw new Error('请先在「设置」中填写 AI API Key');
  }

  const base = settings.aiApiBase.trim().replace(/\/+$/, '');
  const model = settings.aiModel.trim();
  if (!base || !model) {
    throw new Error('请先在「设置」中填写 AI 接口地址与模型名称');
  }

  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), 20000);

  let response: Response;
  try {
    response = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${settings.aiApiKey.trim()}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('AI 解析超时，请检查网络后重试');
    }
    throw new Error('无法连接 AI 服务，请检查网络或接口地址');
  } finally {
    globalThis.clearTimeout(timeoutId);
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(formatAiHttpError(response.status, errText));
  }

  try {
    const data = await response.json();
    return data?.choices?.[0]?.message?.content ?? '';
  } catch {
    throw new Error('AI 接口返回格式异常，请核对「设置」里的接口地址');
  }
}

function stripJsonFence(raw: string): string {
  const trimmed = raw.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fencedMatch?.[1]) {
    return fencedMatch[1].trim();
  }
  return trimmed;
}

function readStringField(val: unknown): string {
  return typeof val === 'string' ? val.trim() : '';
}

function cleanOriginField(val: unknown, stripAllBrackets = false): string | undefined {
  const raw = readStringField(val);
  const cleaned = (
    stripAllBrackets ? raw.replace(/[【】[\]()（）]/g, '') : raw.replace(/[【】]/g, '')
  ).trim();
  if (!cleaned) return undefined;
  if (/^(?:无|无来源|非外来词|none|null|n\/?a|unknown|なし|[-—–]+)$/i.test(cleaned)) {
    return undefined;
  }
  return cleaned;
}

export async function lookupWithAI(
  query: string,
  contextSentence: string | undefined,
  settings: AppSettings
): Promise<DictEntry> {
  const systemPrompt =
    '你是一个精准的日汉词典助手，服务于正在读日语小说的中文母语者。' +
    '请将用户给出的日语词汇（若为变形词请自动还原成辞书原型）解析为简洁准确的 JSON：' +
    '{"word":"辞书原型（优先常用汉字写法）","reading":"平假名读音（外来词填片假名）","pos":"中文词性如五段动词/一段动词/名词/い形容词/な形容词/副词","meaning":"简洁中文释义，若有小说上下文请优先突出当前语境最贴切的意思，多个义项用分号分隔","originWord":"若为外来词（外来語）填原本外语单词拼写（如 ransel、Arbeit、elevator），非外来词留空字符串","originLang":"若为外来词填来源语种中文简称（仅填 1-2 字如 英、德、荷、法、葡、西、意、俄、拉丁、韩），非外来词留空字符串"}。' +
    '只输出纯 JSON，不要包含 Markdown 代码块或额外文字。';

  const userPrompt = contextSentence
    ? `请解析词汇：「${query}」\n小说上下文原句：「${contextSentence}」`
    : `请解析日语词汇：「${query}」`;

  const content = await callAiChatCompletion(systemPrompt, userPrompt, settings);
  const cleaned = stripJsonFence(content);

  try {
    const parsed = JSON.parse(cleaned) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('non-object JSON');
    }

    const originWord = cleanOriginField(parsed.originWord, false);
    const originLang = cleanOriginField(parsed.originLang, true);

    return {
      word: readStringField(parsed.word) || query,
      reading: readStringField(parsed.reading),
      pos: readStringField(parsed.pos) || '词汇',
      meaning: readStringField(parsed.meaning),
      ...(originWord ? { originWord } : {}),
      ...(originLang ? { originLang } : {}),
      source: 'ai',
    };
  } catch {
    return {
      word: query,
      reading: '',
      pos: 'AI 解析',
      meaning: content.trim() || '解析失败，请手动填写',
      source: 'ai',
    };
  }
}

export async function analyzeNovelPassageWithAI(
  passage: string,
  settings: AppSettings
): Promise<NovelAnalysisResult> {
  const trimmed = passage.trim();
  if (!trimmed) {
    throw new Error('请先粘贴需要解析的小说句子或段落');
  }

  const systemPrompt =
    '你是一个精通日语小说阅读的日汉翻译与语法讲解助手。请结合小说语境，将用户给出的日语句子或段落解析为纯 JSON：' +
    '{"translation":"自然流畅且贴合小说语境的中文翻译","breakdown":[{"term":"关键生词、惯用表达或语法点","reading":"平假名读音（可选）","explanation":"简明中文解释及在当前句子中的作用"}],"nuance":"语气、主语省略或文体提示（可选，没有可留空字符串）"}。' +
    '只输出纯 JSON，不要包含 Markdown 代码块或额外文字。';

  const userPrompt = `请解析以下日语小说片段：\n${trimmed}`;
  const content = await callAiChatCompletion(systemPrompt, userPrompt, settings);
  const cleaned = stripJsonFence(content);

  try {
    const parsed = JSON.parse(cleaned) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('non-object JSON');
    }

    const breakdown: NovelAnalysisKeyPoint[] = Array.isArray(parsed.breakdown)
      ? parsed.breakdown
          .map((item): NovelAnalysisKeyPoint | null => {
            if (!item || typeof item !== 'object') return null;
            const rec = item as Record<string, unknown>;
            const term = readStringField(rec.term);
            const explanation = readStringField(rec.explanation);
            if (!term || !explanation) return null;
            const reading = readStringField(rec.reading);
            return {
              term,
              reading: reading || undefined,
              explanation,
            };
          })
          .filter((item): item is NovelAnalysisKeyPoint => item !== null)
      : [];

    const nuance = readStringField(parsed.nuance);
    return {
      translation: readStringField(parsed.translation) || content.trim() || '未能生成翻译',
      breakdown,
      nuance: nuance || undefined,
    };
  } catch {
    return {
      translation: content.trim() || '未能生成翻译',
      breakdown: [],
    };
  }
}
