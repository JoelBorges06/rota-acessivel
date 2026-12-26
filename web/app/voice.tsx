import { report } from "./diagnostics";
import { useEffect, useState, useRef } from "react";
import { mobileBridge } from "./mobile-navigation";
const key = "rota:voice";
const defaults = { volume: 1, speechRate: 1 };
export function useSpeech(simulation: boolean) {
  const [{ volume, speechRate }, set] = useState(defaults);
  const [audioError, setAudioError] = useState(false);
  useEffect(() => {
    function change(e: Event) {
      set((e as CustomEvent).detail);
    }
    try {
      const s = JSON.parse(localStorage.getItem(key) || "null");
      if (
        Number.isFinite(s?.volume) &&
        s.volume >= 0.1 &&
        s.volume <= 1 &&
        Number.isFinite(s.speechRate) &&
        s.speechRate >= 0.6 &&
        s.speechRate <= 1.6
      )
        set(s);
    } catch {}
    window.addEventListener(key, change);
    return () => window.removeEventListener(key, change);
  }, []);
  function previewVoice(text: string) {
    const bridge = mobileBridge();
    if (
      !simulation ||
      !bridge ||
      !(window as Window & { rotaPreviewVoice?: boolean }).rotaPreviewVoice
    )
      return false;
    bridge.postMessage(
      JSON.stringify({
        type: "preview-voice",
        id: "preview",
        text,
        volume,
        speechRate,
      }),
    );
    return true;
  }
  const utterance = useRef<SpeechSynthesisUtterance | null>(null);
  function silence() {
    if (previewVoice("")) return;
    if (!utterance.current) return;
    utterance.current = null;
    window.speechSynthesis?.cancel();
  }
  function speak(text: string) {
    if (simulation ? previewVoice(text) : mobileBridge()) return;
    if (simulation) silence();
    // Queue advance notices. Immediate turns and arrival supersede old prompts.
    if (text.includes("Agora,") || text.includes("chegou ao destino"))
      silence();
    try {
      const audio = new SpeechSynthesisUtterance(text);
      audio.lang = "pt-BR";
      audio.rate = speechRate;
      audio.volume = volume;
      utterance.current = audio;
      audio.onend = () => {
        if (utterance.current === audio) utterance.current = null;
      };
      audio.onerror = () => {
        if (utterance.current === audio) {
          utterance.current = null;
          report("audio");
          setAudioError(true);
        }
      };
      window.speechSynthesis.speak(audio);
    } catch {
      utterance.current = null;
      report("audio");
      setAudioError(true);
    }
  }

  return { volume, speechRate, speak, silence, audioError, setAudioError };
}
export function VoiceControls() {
  const { volume, speechRate, speak, audioError, setAudioError } =
    useSpeech(true);
  const [legacy, show] = useState(false);
  useEffect(
    () =>
      show(
        !!mobileBridge() &&
          !(window as Window & { rotaVoiceControls?: boolean })
            .rotaVoiceControls,
      ),
    [],
  );
  function save(settings: typeof defaults) {
    window.dispatchEvent(new CustomEvent(key, { detail: settings }));
    try {
      localStorage.setItem(key, JSON.stringify(settings));
    } catch {}
  }
  return (
    <details className="tools">
      <summary>Voz da navegação</summary>
      {legacy ? (
        <p>Atualize o aplicativo para ajustar a voz.</p>
      ) : (
        <>
          <label>
            Volume · {Math.round(volume * 100)}%
            <input
              style={{ width: "100%", accentColor: "#008575" }}
              type="range"
              min="10"
              max="100"
              step="10"
              value={Math.round(volume * 100)}
              onChange={(e) =>
                save({ volume: Number(e.target.value) / 100, speechRate })
              }
            />
          </label>
          <label>
            Velocidade · {speechRate.toFixed(1).replace(".", ",")}×
            <input
              style={{ width: "100%", accentColor: "#008575" }}
              type="range"
              min="0.6"
              max="1.6"
              step="0.1"
              value={speechRate}
              onChange={(e) =>
                save({ volume, speechRate: Number(e.target.value) })
              }
            />
          </label>
          <button
            type="button"
            onClick={() => {
              setAudioError(false);
              speak("Em cinquenta metros, vire à direita.");
            }}
          >
            Testar voz
          </button>
          {audioError && (
            <p role="status">Voz indisponível neste dispositivo.</p>
          )}
        </>
      )}
    </details>
  );
}
