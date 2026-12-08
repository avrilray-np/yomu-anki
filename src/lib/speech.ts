export function speakJapanese(text: string): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  const trimmed = text.trim();
  if (!trimmed) return;

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(trimmed);
  utterance.lang = 'ja-JP';
  utterance.rate = 0.92;

  const voices = window.speechSynthesis.getVoices();
  const jaVoice =
    voices.find((v) => v.lang.toLowerCase().startsWith('ja') && v.localService) ??
    voices.find((v) => v.lang.toLowerCase().startsWith('ja'));
  if (jaVoice) {
    utterance.voice = jaVoice;
  }

  window.speechSynthesis.speak(utterance);
}
