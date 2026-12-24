const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRrQBAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YZABAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICA';

interface NavigatorWithAudioSession extends Navigator {
  audioSession?: {
    type: string;
  };
}

export interface SpeakOptions {
  onError?: (message: string) => void;
}

let silentAudioEl: HTMLAudioElement | null = null;
const activeUtterances = new Set<SpeechSynthesisUtterance>();
let speechSeq = 0;

/**
 * Promotes iOS WebKit audio routing to the Media Playback session during a user gesture
 * via navigator.audioSession and a minimal silent HTML5 <audio> pulse.
 */
function unlockPlaybackAudioSession(): void {
  if (typeof navigator !== 'undefined' && 'audioSession' in navigator) {
    try {
      const nav = navigator as NavigatorWithAudioSession;
      if (nav.audioSession) {
        nav.audioSession.type = 'playback';
      }
    } catch {
      // Ignore unsupported audioSession assignment
    }
  }

  if (typeof Audio === 'undefined') return;
  try {
    if (!silentAudioEl) {
      silentAudioEl = new Audio(SILENT_WAV_DATA_URI);
      silentAudioEl.preload = 'auto';
      silentAudioEl.setAttribute('playsinline', 'true');
      silentAudioEl.setAttribute('webkit-playsinline', 'true');
    }
    if (silentAudioEl.readyState > 0) {
      silentAudioEl.currentTime = 0;
    }
    void silentAudioEl.play().catch(() => undefined);
  } catch {
    // Ignore audio unlock errors when blocked
  }
}

export function speakJapanese(text: string, options?: SpeakOptions): boolean {
  if (
    typeof window === 'undefined' ||
    !('speechSynthesis' in window) ||
    typeof SpeechSynthesisUtterance === 'undefined'
  ) {
    options?.onError?.('当前浏览器不支持语音朗读');
    return false;
  }

  const trimmed = text.trim();
  if (!trimmed) return false;

  unlockPlaybackAudioSession();

  const seq = ++speechSeq;
  for (const prev of activeUtterances) {
    prev.onend = null;
    prev.onerror = null;
  }
  activeUtterances.clear();

  const synth = window.speechSynthesis;
  // Avoid calling cancel() unconditionally when idle, which drops speak() on iOS WebKit
  if (synth.speaking || synth.pending) {
    synth.cancel();
  }
  if (synth.paused) {
    synth.resume();
  }

  const utterance = new SpeechSynthesisUtterance(trimmed);
  utterance.lang = 'ja-JP';
  utterance.rate = 0.92;

  const voices = synth.getVoices();
  const jaVoice =
    voices.find((v) => v.lang.toLowerCase().startsWith('ja') && v.localService) ??
    voices.find((v) => v.lang.toLowerCase().startsWith('ja'));
  if (jaVoice) {
    utterance.voice = jaVoice;
  }

  // Retain reference in a Set with side-effecting cleanup so minifiers preserve GC protection
  activeUtterances.add(utterance);
  utterance.onend = () => {
    activeUtterances.delete(utterance);
  };
  utterance.onerror = (event) => {
    activeUtterances.delete(utterance);
    if (speechSeq !== seq) return;
    if (event.error === 'canceled' || event.error === 'interrupted') return;
    options?.onError?.('语音朗读失败，请检查音量或系统日语语音包');
  };

  synth.speak(utterance);
  return true;
}
