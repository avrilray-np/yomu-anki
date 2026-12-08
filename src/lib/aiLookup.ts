import type { AppSettings, DictEntry } from '../types';

export async function lookupWithAI(
  query: string,
  contextSentence: string | undefined,
  settings: AppSettings
): Promise<DictEntry> {
  if (!settings.aiApiKey.trim()) {
    throw new Error('请先在「设置」中填写 AI API Key');
  }

  const base = (settings.aiApiBase || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const model = settings.aiModel || 'gpt-4o-mini';

  const systemPrompt =
    '你是一个精准的日汉词典助手，服务于正在读日语小说的中文母语者。' +
    '请将用户给出的日语词汇（若为变形词请自动还原成辞书原型）解析为简洁准确的 JSON：' +
    '{"word":"辞书原型（优先常用汉字写法）","reading":"平假名读音","pos":"中文词性如五段动词/一段动词/名词/い形容词/な形容词/副词","meaning":"简洁中文释义，若有小说上下文请优先突出当前语境最贴切的意思，多个义项用分号分隔"}。' +
    '只输出纯 JSON，不要包含 Markdown 代码块或额外文字。';

  const userPrompt = contextSentence
    ? `请解析词汇：「${query}」\n小说上下文原句：「${contextSentence}」`
    : `请解析日语词汇：「${query}」`;

  const response = await fetch(`${base}/chat/completions`, {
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
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`AI 请求失败 (${response.status}): ${errText.slice(0, 180)}`);
  }

  const data = await response.json();
  const content: string = data?.choices?.[0]?.message?.content ?? '';
  const cleaned = content
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  let parsed: Partial<DictEntry>;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    // Fallback if model returned non-JSON prose
    return {
      word: query,
      reading: '',
      pos: 'AI 解析',
      meaning: content.trim() || '解析失败，请手动填写',
      source: 'ai',
    };
  }

  return {
    word: parsed.word?.trim() || query,
    reading: parsed.reading?.trim() || '',
    pos: parsed.pos?.trim() || '词汇',
    meaning: parsed.meaning?.trim() || '',
    source: 'ai',
  };
}
