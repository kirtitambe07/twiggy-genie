"use client";
// Voice ordering with the browser's built-in speech features (Chrome and Edge).
import { useEffect, useRef, useState } from "react";

export default function Voice({ onText, reply, disabled }:
  { onText: (t: string) => void; reply: string; disabled: boolean }) {
  const [listening, setListening] = useState(false);
  const speakNext = useRef(false); // read replies aloud only after a spoken request

  useEffect(() => {
    if (!reply || !speakNext.current) return;
    speechSynthesis.cancel();
    const speech = new SpeechSynthesisUtterance(reply);
    speech.lang = "en-IN";
    speechSynthesis.speak(speech);
  }, [reply]);

  function listen() {
    const w = window as any;
    const Recognition = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Recognition) return alert("Voice works in Chrome or Edge.");
    speechSynthesis.cancel();
    const mic = new Recognition();
    mic.lang = "en-IN";
    mic.onresult = (e: any) => {
      speakNext.current = true;
      onText(e.results[0][0].transcript);
    };
    mic.onend = () => setListening(false);
    mic.onerror = () => setListening(false);
    setListening(true);
    mic.start();
  }

  return (
    <button type="button" aria-label="Speak your order" onClick={listen} disabled={disabled || listening}
      className="rounded-xl border border-orange-300 px-4 py-2 text-lg disabled:opacity-50">
      {listening ? "🔴" : "🎤"}
    </button>
  );
}
