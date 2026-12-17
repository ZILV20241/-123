// A single speech queue across reports, the duty desk and automated notices.
let active = null;
const emit = (speaking, index = 0) =>
  window.dispatchEvent(
    new CustomEvent("zero-voice", { detail: { speaking, index } }),
  );
export function stopVoice() {
  if (!active) return;
  const old = active;
  active = null;
  clearTimeout(old.timer);
  window.speechSynthesis?.cancel();
  emit(false);
}
export function speak(text, notify) {
  stopVoice();
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
    notify("当前浏览器不支持语音合成，可查看文字简报");
    return;
  }
  const u = new SpeechSynthesisUtterance(text);
  active = u;
  u.lang = "zh-CN";
  u.rate = 0.97;
  const fail = () => {
    if (active === u) {
      stopVoice();
      notify("无法播报，请检查中文语音包和浏览器声音权限");
    }
  };
  u.onstart = () => {
    if (active === u) {
      clearTimeout(u.timer);
      emit(true);
    }
  };
  u.onboundary = (e) => {
    if (active === u) emit(true, e.charIndex);
  };
  u.onend = () => {
    if (active === u) {
      active = null;
      clearTimeout(u.timer);
      emit(false);
    }
  };
  u.onerror = fail;
  u.timer = setTimeout(fail, 6500);
  try {
    window.speechSynthesis.speak(u);
  } catch {
    fail();
  }
  return u;
}
export function isSpeaking() {
  return !!active && !!window.speechSynthesis?.speaking;
}
