import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Cloud,
  Database,
  Download,
  Eye,
  EyeOff,
  RefreshCw,
  Sparkles,
  Upload,
} from 'lucide-react';
import type { AiProviderKey, AppSettings, Deck, VocabCard } from '../types';
import { exportAsCsv, exportAsJson } from '../lib/db';
import type { SyncSummary } from '../lib/cloudflareSync';
import { checkForPwaUpdate } from '../lib/pwaUpdate';
import {
  AI_PROVIDERS,
  getProviderProfile,
  normalizeAiSettings,
  switchAiProvider,
  updateActiveAiProfile,
} from '../lib/aiProviders';

interface SettingsViewProps {
  dictCount: number;
  decks: Deck[];
  cards: VocabCard[];
  settings: AppSettings;
  onUpdateSettings: (next: AppSettings) => Promise<void>;
  onImportBackup: (decks: Deck[], cards: VocabCard[]) => Promise<void>;
  onSyncNow: (overrideSettings?: AppSettings) => Promise<SyncSummary>;
}

const MASK_STYLE: React.CSSProperties = {
  WebkitTextSecurity: 'disc',
} as React.CSSProperties;

export const SettingsView: React.FC<SettingsViewProps> = ({
  dictCount,
  decks,
  cards,
  settings,
  onUpdateSettings,
  onImportBackup,
  onSyncNow,
}) => {
  const [form, setForm] = useState<AppSettings>(() =>
    normalizeAiSettings(settings)
  );
  const [savedChip, setSavedChip] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState('');
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateNotice, setUpdateNotice] = useState('');
  const [showAdvancedSync, setShowAdvancedSync] = useState(false);
  const [showPasscode, setShowPasscode] = useState(false);
  const [showAiKey, setShowAiKey] = useState(false);

  const formRef = useRef<AppSettings>(form);
  const onUpdateSettingsRef = useRef(onUpdateSettings);
  onUpdateSettingsRef.current = onUpdateSettings;
  const saveTimerRef = useRef<number | null>(null);
  const savedNoticeTimerRef = useRef<number | null>(null);
  const hasPendingSaveRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const flashSavedChip = useCallback(() => {
    setSavedChip(true);
    if (savedNoticeTimerRef.current !== null) {
      window.clearTimeout(savedNoticeTimerRef.current);
    }
    savedNoticeTimerRef.current = window.setTimeout(() => {
      setSavedChip(false);
      savedNoticeTimerRef.current = null;
    }, 1500);
  }, []);

  const persistSettings = useCallback(
    (next: AppSettings, immediate = false) => {
      formRef.current = next;
      setForm(next);
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }

      if (immediate) {
        hasPendingSaveRef.current = false;
        void onUpdateSettingsRef.current(next).then(flashSavedChip);
        return;
      }

      hasPendingSaveRef.current = true;
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        hasPendingSaveRef.current = false;
        void onUpdateSettingsRef.current(formRef.current).then(flashSavedChip);
      }, 300);
    },
    [flashSavedChip]
  );

  const flushPendingSave = useCallback(() => {
    if (!hasPendingSaveRef.current) return;
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    hasPendingSaveRef.current = false;
    void onUpdateSettingsRef.current(formRef.current);
  }, []);

  useEffect(() => {
    return () => {
      flushPendingSave();
      if (savedNoticeTimerRef.current !== null) {
        window.clearTimeout(savedNoticeTimerRef.current);
      }
    };
  }, [flushPendingSave]);

  // Keep synced metadata & remote preferences fresh without overwriting local key edits
  useEffect(() => {
    setForm((prev) => {
      const updated = {
        ...prev,
        defaultDeckId: settings.defaultDeckId,
        showFuriganaInReview: settings.showFuriganaInReview,
        preferencesUpdatedAt: settings.preferencesUpdatedAt,
        lastSyncedAt: settings.lastSyncedAt,
      };
      formRef.current = updated;
      return updated;
    });
  }, [
    settings.defaultDeckId,
    settings.showFuriganaInReview,
    settings.preferencesUpdatedAt,
    settings.lastSyncedAt,
  ]);

  const handleSync = async () => {
    setSyncing(true);
    setSyncStatus('');
    try {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      hasPendingSaveRef.current = false;
      await onUpdateSettingsRef.current(formRef.current);
      const summary = await onSyncNow(formRef.current);
      setSyncStatus(
        `同步成功：${summary.decksCount} 个词库，${summary.cardsCount} 个单词，${summary.historyCount} 条查询记录`
      );
    } catch (err) {
      setSyncStatus(err instanceof Error ? err.message : '同步失败');
    } finally {
      setSyncing(false);
    }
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

  const activeProvider: AiProviderKey = form.aiProvider ?? 'deepseek';

  return (
    <div className="space-y-4 pb-6">
      {/* Offline Dictionary, Build Version & Local Storage Status */}
      <div className="rounded-2xl bg-white border border-stone-200/90 p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-[#1F2421]">
            <Database className="w-4 h-4 text-[#C84B31]" />
            词库状态
            <span className="text-[11px] font-normal text-stone-400">
              v{__APP_VERSION__}
            </span>
          </div>
          <button
            type="button"
            disabled={checkingUpdate}
            onClick={async () => {
              setCheckingUpdate(true);
              setUpdateNotice('');
              try {
                const res = await checkForPwaUpdate();
                if (res === 'updated') {
                  setUpdateNotice('发现新版本，正在更新...');
                } else if (res === 'up-to-date') {
                  setUpdateNotice('已是最新版本');
                } else {
                  setUpdateNotice('当前环境不支持在线检查');
                }
              } catch {
                setUpdateNotice('检查更新失败，请重试');
              } finally {
                setCheckingUpdate(false);
              }
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-stone-200 text-[11px] font-medium text-stone-600 hover:bg-stone-50 active:scale-95 transition disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${checkingUpdate ? 'animate-spin' : ''}`} />
            {checkingUpdate ? '检查中' : '检查更新'}
          </button>
        </div>
        <p className="text-xs text-stone-600 leading-relaxed">
          已收录 <strong>{cards.length}</strong> 词 ·{' '}
          <strong>{decks.length}</strong> 个词库 · 离线词典{' '}
          <strong>{dictCount.toLocaleString()}</strong> 词
        </p>
        {updateNotice && (
          <p className="text-[11px] text-stone-500">{updateNotice}</p>
        )}
      </div>

      {/* Cloudflare D1 Cloud Sync */}
      <div className="rounded-2xl bg-white border border-stone-200/90 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-[#1F2421]">
            <Cloud className="w-4 h-4 text-emerald-600" />
            云端同步
            {savedChip && (
              <span className="text-[11px] font-normal text-emerald-600">
                已自动保存
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setShowAdvancedSync((v) => !v)}
            className="text-xs text-stone-500 hover:text-stone-800"
          >
            {showAdvancedSync ? '收起' : '高级'}
          </button>
        </div>

        <div className="space-y-2.5">
          <div>
            <label className="block text-xs font-medium text-stone-500 mb-1">
              个人同步口令
            </label>
            <div className="relative">
              <input
                type="text"
                name="yomu-sync-token"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                data-1p-ignore="true"
                data-lpignore="true"
                style={showPasscode ? undefined : MASK_STYLE}
                value={form.syncPasscode}
                onChange={(e) =>
                  persistSettings({
                    ...formRef.current,
                    syncPasscode: e.target.value,
                  })
                }
                onBlur={flushPendingSave}
                placeholder="输入口令..."
                className="w-full rounded-xl border border-stone-300 pl-3 pr-9 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#C84B31]/30"
              />
              <button
                type="button"
                onClick={() => setShowPasscode((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700"
                aria-label={showPasscode ? '隐藏口令' : '显示口令'}
              >
                {showPasscode ? (
                  <EyeOff className="w-3.5 h-3.5" />
                ) : (
                  <Eye className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-stone-700 cursor-pointer">
            <input
              type="checkbox"
              checked={form.autoSync}
              onChange={(e) =>
                persistSettings(
                  { ...formRef.current, autoSync: e.target.checked },
                  true
                )
              }
              className="rounded accent-[#C84B31]"
            />
            自动后台同步
          </label>

          {showAdvancedSync && (
            <div>
              <label className="block text-xs font-medium text-stone-500 mb-1">
                同步服务地址
              </label>
              <input
                type="url"
                autoComplete="off"
                value={form.syncApiUrl}
                onChange={(e) =>
                  persistSettings({
                    ...formRef.current,
                    syncApiUrl: e.target.value,
                  })
                }
                onBlur={flushPendingSave}
                placeholder="https://yomu-anki.<your-subdomain>.workers.dev"
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#C84B31]/30"
              />
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="text-[11px] text-stone-400">
            {settings.lastSyncedAt || form.lastSyncedAt
              ? `上次同步：${new Date(
                  (settings.lastSyncedAt ?? form.lastSyncedAt)!
                ).toLocaleString('zh-CN')}`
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
          <p className="text-xs rounded-xl px-3 py-2 bg-stone-100 text-stone-700 break-words [overflow-wrap:anywhere]">
            {syncStatus}
          </p>
        )}
      </div>

      {/* AI Context Lookup Config (Per-provider isolated, auto-saved, autofill-resistant) */}
      <div className="rounded-2xl bg-white border border-stone-200/90 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-[#1F2421]">
            <Sparkles className="w-4 h-4 text-indigo-600" />
            AI 解析配置
          </div>
          {savedChip && (
            <span className="text-[11px] text-emerald-600">已自动保存</span>
          )}
        </div>

        <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-stone-100">
          {AI_PROVIDERS.map((provider) => {
            const active = activeProvider === provider.key;
            const hasKey = Boolean(
              (active
                ? form.aiApiKey
                : getProviderProfile(form, provider.key).apiKey
              ).trim()
            );
            return (
              <button
                key={provider.key}
                type="button"
                onClick={() => {
                  setShowAiKey(false);
                  persistSettings(switchAiProvider(formRef.current, provider.key), true);
                }}
                className={`inline-flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-lg text-xs font-medium transition ${
                  active
                    ? 'bg-white text-[#1F2421] shadow-2xs font-semibold'
                    : 'text-stone-500 hover:text-stone-800'
                }`}
              >
                <span className="truncate">{provider.label}</span>
                {hasKey && (
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"
                    aria-label="已填写密钥"
                  />
                )}
              </button>
            );
          })}
        </div>

        <div className="space-y-2.5">
          {activeProvider === 'custom' && (
            <div>
              <label className="block text-xs font-medium text-stone-500 mb-1">
                API Base URL
              </label>
              <input
                type="url"
                autoComplete="off"
                value={form.aiApiBase}
                onChange={(e) =>
                  persistSettings(
                    updateActiveAiProfile(formRef.current, {
                      apiBase: e.target.value,
                    })
                  )
                }
                onBlur={flushPendingSave}
                placeholder="https://api.example.com/v1"
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#C84B31]/30"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-medium text-stone-500 mb-1">
                API Key
              </label>
              <div className="relative">
                <input
                  type="text"
                  name={`yomu-ai-key-${activeProvider}`}
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  data-1p-ignore="true"
                  data-lpignore="true"
                  style={showAiKey ? undefined : MASK_STYLE}
                  value={form.aiApiKey}
                  onChange={(e) =>
                    persistSettings(
                      updateActiveAiProfile(formRef.current, {
                        apiKey: e.target.value,
                      })
                    )
                  }
                  onBlur={flushPendingSave}
                  placeholder="sk-..."
                  className="w-full rounded-xl border border-stone-300 pl-3 pr-9 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#C84B31]/30"
                />
                <button
                  type="button"
                  onClick={() => setShowAiKey((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700"
                  aria-label={showAiKey ? '隐藏密钥' : '显示密钥'}
                >
                  {showAiKey ? (
                    <EyeOff className="w-3.5 h-3.5" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-500 mb-1">
                模型名称
              </label>
              <input
                type="text"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                value={form.aiModel}
                onChange={(e) =>
                  persistSettings(
                    updateActiveAiProfile(formRef.current, {
                      model: e.target.value,
                    })
                  )
                }
                onBlur={flushPendingSave}
                placeholder={activeProvider === 'custom' ? '模型 ID' : ''}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#C84B31]/30"
              />
            </div>
          </div>
        </div>
      </div>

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
    </div>
  );
};
