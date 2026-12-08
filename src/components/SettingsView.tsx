import React, { useRef, useState } from 'react';
import {
  Check,
  Cloud,
  Copy,
  Database,
  Download,
  RefreshCw,
  Smartphone,
  Sparkles,
  Upload,
} from 'lucide-react';
import type { AppSettings, Deck, VocabCard } from '../types';
import { exportAsCsv, exportAsJson } from '../lib/db';
import { SUPABASE_SETUP_SQL, syncWithSupabase } from '../lib/supabaseSync';

interface SettingsViewProps {
  dictCount: number;
  decks: Deck[];
  cards: VocabCard[];
  settings: AppSettings;
  onUpdateSettings: (next: AppSettings) => Promise<void>;
  onImportBackup: (decks: Deck[], cards: VocabCard[]) => Promise<void>;
  onAfterSync: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  dictCount,
  decks,
  cards,
  settings,
  onUpdateSettings,
  onImportBackup,
  onAfterSync,
}) => {
  const [form, setForm] = useState<AppSettings>(settings);
  const [savedNotice, setSavedNotice] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState('');
  const [copiedSql, setCopiedSql] = useState(false);
  const [showSql, setShowSql] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await onUpdateSettings(form);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleSync = async () => {
    setSyncing(true);
    setSyncStatus('');
    try {
      await onUpdateSettings(form);
      const summary = await syncWithSupabase(form);
      const nextSettings = { ...form, lastSyncedAt: summary.syncedAt };
      setForm(nextSettings);
      await onUpdateSettings(nextSettings);
      await onAfterSync();
      setSyncStatus(
        `同步成功：共 ${summary.decksCount} 个词库，${summary.cardsCount} 个单词`
      );
    } catch (err) {
      setSyncStatus(err instanceof Error ? err.message : '同步失败');
    } finally {
      setSyncing(false);
    }
  };

  const handleCopySql = async () => {
    await navigator.clipboard.writeText(SUPABASE_SETUP_SQL);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 2000);
  };

  const downloadFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!Array.isArray(parsed.decks) || !Array.isArray(parsed.cards)) {
        throw new Error('备份文件格式不正确');
      }
      if (
        !window.confirm(
          `将导入 ${parsed.decks.length} 个词库和 ${parsed.cards.length} 个单词（会覆盖当前本地数据），确定继续吗？`
        )
      ) {
        return;
      }
      await onImportBackup(parsed.decks, parsed.cards);
      alert('导入成功！');
    } catch (err) {
      alert(err instanceof Error ? err.message : '导入失败');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-4 pb-6">
      {/* Offline Dictionary & Local Storage Status */}
      <div className="rounded-2xl bg-white border border-stone-200/90 p-4 space-y-2">
        <div className="flex items-center gap-2 text-sm font-bold text-[#1F2421]">
          <Database className="w-4 h-4 text-[#C84B31]" />
          本地词库与存储状态
        </div>
        <p className="text-xs text-stone-600 leading-relaxed">
          • 离线日汉词典已内置：<strong>{dictCount.toLocaleString()}</strong> 词条（支持断网秒查）<br />
          • 本地已收录：<strong>{cards.length}</strong> 个生词，分布在{' '}
          <strong>{decks.length}</strong> 个主题词库
        </p>
      </div>

      {/* Supabase Cloud Sync */}
      <div className="rounded-2xl bg-white border border-stone-200/90 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-[#1F2421]">
            <Cloud className="w-4 h-4 text-emerald-600" />
            Supabase 云同步（可选）
          </div>
          <button
            type="button"
            onClick={() => setShowSql((v) => !v)}
            className="text-xs text-[#C84B31] font-medium hover:underline"
          >
            {showSql ? '收起建表 SQL' : '查看建表 SQL'}
          </button>
        </div>

        <p className="text-xs text-stone-500 leading-relaxed">
          平时数据直接保存在手机浏览器本地；填入你自己的 Supabase 项目配置后，可随时在手机和电脑之间双向合并同步。
        </p>

        {showSql && (
          <div className="rounded-xl bg-stone-900 text-stone-100 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-stone-400">
                粘贴到 Supabase → SQL Editor 运行一次即可
              </span>
              <button
                type="button"
                onClick={handleCopySql}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-[11px]"
              >
                {copiedSql ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-400" />
                    已复制
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    复制 SQL
                  </>
                )}
              </button>
            </div>
            <pre className="text-[11px] overflow-x-auto leading-relaxed text-stone-200">
              {SUPABASE_SETUP_SQL}
            </pre>
          </div>
        )}

        <div className="space-y-2.5">
          <div>
            <label className="block text-xs font-medium text-stone-500 mb-1">
              Project URL
            </label>
            <input
              type="url"
              value={form.supabaseUrl}
              onChange={(e) =>
                setForm({ ...form, supabaseUrl: e.target.value })
              }
              placeholder="https://xxxx.supabase.co"
              className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#C84B31]/30"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-stone-500 mb-1">
              Anon / Publishable Key
            </label>
            <input
              type="password"
              value={form.supabaseAnonKey}
              onChange={(e) =>
                setForm({ ...form, supabaseAnonKey: e.target.value })
              }
              placeholder="eyJhbGciOi..."
              className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#C84B31]/30"
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="text-[11px] text-stone-400">
            {form.lastSyncedAt
              ? `上次同步：${new Date(form.lastSyncedAt).toLocaleString('zh-CN')}`
              : '尚未同步过'}
          </span>
          <button
            type="button"
            onClick={handleSync}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold active:scale-95 transition disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? '同步中...' : '立即双向同步'}
          </button>
        </div>

        {syncStatus && (
          <p className="text-xs rounded-xl px-3 py-2 bg-stone-100 text-stone-700">
            {syncStatus}
          </p>
        )}
      </div>

      {/* AI Context Lookup Config */}
      <div className="rounded-2xl bg-white border border-stone-200/90 p-4 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-[#1F2421]">
          <Sparkles className="w-4 h-4 text-indigo-600" />
          AI 语境解析配置（可选）
        </div>
        <p className="text-xs text-stone-500 leading-relaxed">
          遇到离线词库没有的小说生僻词、拟声词，或想结合原句看当前语境释义时使用（支持 OpenAI / DeepSeek / Gemini 等 OpenAI 兼容接口，Key 仅保存在你的设备本地）。
        </p>

        <div className="flex flex-wrap gap-1.5">
          {[
            {
              label: 'DeepSeek',
              base: 'https://api.deepseek.com/v1',
              model: 'deepseek-chat',
            },
            {
              label: 'OpenAI',
              base: 'https://api.openai.com/v1',
              model: 'gpt-4o-mini',
            },
            {
              label: 'Gemini 兼容',
              base: 'https://generativelanguage.googleapis.com/v1beta/openai',
              model: 'gemini-2.5-flash',
            },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() =>
                setForm({
                  ...form,
                  aiApiBase: preset.base,
                  aiModel: preset.model,
                })
              }
              className="px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 text-[11px] font-medium text-stone-700"
            >
              填入 {preset.label}
            </button>
          ))}
        </div>

        <div className="space-y-2.5">
          <div>
            <label className="block text-xs font-medium text-stone-500 mb-1">
              API Base URL
            </label>
            <input
              type="url"
              value={form.aiApiBase}
              onChange={(e) => setForm({ ...form, aiApiBase: e.target.value })}
              className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#C84B31]/30"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-medium text-stone-500 mb-1">
                API Key
              </label>
              <input
                type="password"
                value={form.aiApiKey}
                onChange={(e) => setForm({ ...form, aiApiKey: e.target.value })}
                placeholder="sk-..."
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#C84B31]/30"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-500 mb-1">
                模型名称
              </label>
              <input
                type="text"
                value={form.aiModel}
                onChange={(e) => setForm({ ...form, aiModel: e.target.value })}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#C84B31]/30"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Save Settings Button */}
      <button
        type="submit"
        className="w-full py-3 rounded-2xl bg-[#22333B] hover:bg-[#1b2930] text-white font-semibold text-sm shadow-xs active:scale-[0.99] transition"
      >
        {savedNotice ? '配置已保存 ✓' : '保存配置'}
      </button>

      {/* Backup Export / Import */}
      <div className="rounded-2xl bg-white border border-stone-200/90 p-4 space-y-3">
        <h3 className="text-sm font-bold text-[#1F2421]">本地备份与导出</h3>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              downloadFile(
                exportAsJson(decks, cards),
                `yomu-anki-backup-${new Date().toISOString().slice(0, 10)}.json`,
                'application/json'
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-xs font-medium text-stone-700"
          >
            <Download className="w-3.5 h-3.5" />
            导出 JSON 完整备份
          </button>
          <button
            type="button"
            onClick={() =>
              downloadFile(
                exportAsCsv(decks, cards),
                `yomu-anki-words-${new Date().toISOString().slice(0, 10)}.csv`,
                'text/csv;charset=utf-8'
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-xs font-medium text-stone-700"
          >
            <Download className="w-3.5 h-3.5" />
            导出 CSV 表格
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-stone-300 hover:bg-stone-50 text-xs font-medium text-stone-700"
          >
            <Upload className="w-3.5 h-3.5" />
            从 JSON 恢复
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportFile}
            className="hidden"
          />
        </div>
      </div>

      {/* Mobile PWA Guide */}
      <div className="rounded-2xl bg-amber-50/70 border border-amber-200/80 p-4 space-y-1.5">
        <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
          <Smartphone className="w-4 h-4" />
          手机安装为 PWA（离线像 App 一样使用）
        </div>
        <p className="text-xs text-amber-800/90 leading-relaxed">
          • <strong>iPhone Safari</strong>：点底部「分享」图标 →「添加到主屏幕」。<br />
          • <strong>Android Chrome / Edge</strong>：点右上角菜单 →「安装应用」或「添加到主屏幕」。<br />
          安装后词典与所有生词会缓存在本机，坐地铁无网也能随时查词和刷卡片。
        </p>
      </div>
    </form>
  );
};
