import { useEffect, useId, useRef, useState } from 'react';
import { MapPin, MessageCircle, Mic, MicOff, Send, Volume2, VolumeX, X } from 'lucide-react';
import { type AssistantChatMessage, useAppContext } from '../../contexts/AppContext';
import { resolveComparisonForAssistantQuestion } from '../../lib/aqiService';
import { askAssistant } from '../../services/apiClient';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  readonly results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike extends Event {
  readonly error: string;
}

interface SpeechRecognitionLike extends EventTarget {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;
type ChatLanguagePref = 'auto' | 'en' | 'hi';

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const QUICK_QUESTIONS_EN = [
  'Can my kids play outside today?',
  'Compare New Delhi and Bengaluru from 12 PM to 2 PM',
  'Is it good for an elderly walk?',
  'Which location is cleaner right now between Pin A and Pin B?',
];

const QUICK_QUESTIONS_HI = [
  'क्या बच्चे आज बाहर खेल सकते हैं?',
  'नई दिल्ली और बेंगलुरु में 12 PM से 2 PM कहाँ हवा साफ है?',
  'बुजुर्गों के टहलने के लिए कौन सा समय ठीक है?',
  'दोनों लोकेशन में से कहाँ हवा साफ और भरोसेमंद है?',
];

interface AiChatWidgetProps {
  variant?: 'page' | 'popup';
  onClose?: () => void;
}

export function AiChatWidget({ variant = 'page', onClose }: AiChatWidgetProps) {
  const {
    selectedLocation: location,
    setSelectedLocation,
    duration,
    userProfile,
    twoPinComparison,
    assistantMessages: messages,
    setAssistantMessages: setMessages,
  } = useAppContext();
  const inputId = useId();
  const [chatLang, setChatLang] = useState<ChatLanguagePref>('auto');
  const [lastDetectedLang, setLastDetectedLang] = useState<'en' | 'hi'>('en');
  const greetingName = userProfile?.first_name ? ` ${userProfile.first_name}` : '';
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = useRef(true);
  const hasMountedRef = useRef(false);
  const speechSupported = Boolean(getSpeechRecognitionCtor());
  const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    setMessages((prev) => {
      if (prev.length <= 1 && (!prev[0] || prev[0].id.startsWith('welcome'))) {
        return [
          {
            id: `welcome-${location.name}`,
            role: 'assistant',
            language: chatLang === 'hi' ? 'hi' : 'en',
            text:
              chatLang === 'hi'
                ? `नमस्ते${greetingName ? ` ${greetingName} जी` : ''}! 🌸 ${location.name} की हवा और मौसम के बारे में हिंदी या अंग्रेजी में पूछें 🌿। आप दो जगहों की तुलना भी पूछ सकते हैं 📍✨।`
                : `Hi${greetingName}! 🌸 I'm your gentle Clear Air companion for ${location.name} 🌿. Ask me in English or हिंदी about kids' playtime 🧸, elderly walks 👵🏽, parties 🎉, or comparing two locations 📍!`,
          },
        ];
      }
      return prev;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatLang]);

  useEffect(() => {
    const container = messagesContainerRef.current;
    if (!container) return;
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      container.scrollTop = container.scrollHeight;
      return;
    }
    if (stickToBottomRef.current) {
      container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
    }
  }, [messages, loading]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  function stopSpeaking() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }

  function speakText(text: string, langHint?: 'en' | 'hi') {
    if (!ttsSupported) return;
    window.speechSynthesis.cancel();

    const cleanSpeechText = text
      .replace(/\p{Extended_Pictographic}/gu, '')
      .replace(/\uFE0F/gu, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleanSpeechText) return;

    const isHindi = langHint === 'hi' || /[\u0900-\u097F]/.test(cleanSpeechText);
    const targetBcp47 = isHindi ? 'hi-IN' : 'en-IN';
    const utterance = new SpeechSynthesisUtterance(cleanSpeechText);
    utterance.lang = targetBcp47;
    utterance.rate = 0.96;

    const voices = window.speechSynthesis.getVoices();
    const matchedVoice =
      voices.find((v) => v.lang.toLowerCase() === targetBcp47.toLowerCase()) ||
      voices.find((v) => v.lang.toLowerCase().startsWith(isHindi ? 'hi' : 'en'));
    if (matchedVoice) {
      utterance.voice = matchedVoice;
    }

    utterance.onstart = () => setIsSpeaking(true);
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    setIsSpeaking(true);
    window.speechSynthesis.speak(utterance);
  }

  async function sendQuestion(rawText: string, viaVoice: boolean) {
    const trimmed = rawText.trim();
    if (trimmed.length < 2 || loading) return;

    stopSpeaking();
    setVoiceNote(null);
    stickToBottomRef.current = true;

    const userMsg: AssistantChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: trimmed,
      viaVoice,
    };

    const history = messages
      .filter((m) => !m.id.startsWith('welcome'))
      .slice(-6)
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, userMsg]);
    if (!viaVoice) setInput('');
    setLoading(true);

    try {
      const comparisonCtx = await resolveComparisonForAssistantQuestion(trimmed, twoPinComparison);
      const res = await askAssistant({
        question: trimmed,
        lat: location.lat,
        lon: location.lon,
        name: location.name,
        duration,
        history,
        language: chatLang,
        user_name: userProfile?.first_name,
        comparison_context: comparisonCtx ?? undefined,
      });

      const replyText = res.data.answer;
      const replyLang = res.data.language || (/[\u0900-\u097F]/.test(replyText) ? 'hi' : 'en');
      setLastDetectedLang(replyLang);

      setMessages((prev) => [
        ...prev,
        {
          id: `assistant-${Date.now()}`,
          role: 'assistant',
          language: replyLang,
          text: replyText,
          resolvedLocation: res.data.resolved_location,
        },
      ]);

      if (viaVoice) {
        speakText(replyText, replyLang);
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Sorry, I could not answer right now.';
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          language: 'en',
          text: errMsg,
        },
      ]);
      if (viaVoice) speakText(errMsg, 'en');
    } finally {
      setLoading(false);
    }
  }

  function handleToggleListening() {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceNote('Voice input is not supported in this browser. Try Chrome or Edge, or type your question.');
      return;
    }

    stopSpeaking();
    setVoiceNote(null);

    const activeSpeechLang =
      chatLang === 'hi' || (chatLang === 'auto' && lastDetectedLang === 'hi') ? 'hi-IN' : 'en-IN';

    const recognition = new Ctor();
    recognition.lang = activeSpeechLang;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.continuous = false;

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim() || '';
      setIsListening(false);
      if (transcript) {
        void sendQuestion(transcript, true);
      } else {
        setVoiceNote('Did not catch anything. Please try speaking again.');
      }
    };

    recognition.onerror = (event) => {
      setIsListening(false);
      setVoiceNote(
        event.error === 'not-allowed'
          ? 'Microphone access was blocked. Allow microphone permission to ask by voice.'
          : 'Could not hear clearly. Please try again or type your question.'
      );
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    setIsListening(true);
    recognition.start();
  }

  const baseStarters = chatLang === 'hi' ? QUICK_QUESTIONS_HI : QUICK_QUESTIONS_EN;
  const starterPrompts = twoPinComparison
    ? chatLang === 'hi'
      ? [
          `${twoPinComparison.pinA.name} और ${twoPinComparison.pinB.name} की तुलना करें (${twoPinComparison.windowLabel})`,
          ...baseStarters.slice(0, 2),
        ]
      : [
          `Compare ${twoPinComparison.pinA.name} and ${twoPinComparison.pinB.name} (${twoPinComparison.windowLabel})`,
          ...baseStarters.slice(0, 2),
        ]
    : baseStarters;

  const isPopup = variant === 'popup';

  return (
    <section
      aria-label="Multilingual AI Air Quality Chat"
      className={
        isPopup
          ? 'flex w-full flex-col overflow-hidden rounded-[22px] border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl'
          : 'mx-auto flex max-w-3xl flex-col rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--card-shadow)]'
      }
    >
      <div
        className={`flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] ${
          isPopup ? 'px-4 py-3' : 'px-4 py-3 sm:px-5 sm:py-3.5'
        }`}
      >
        <div className="min-w-0">
          <h2 className="truncate text-sm font-bold text-[var(--text-primary)] sm:text-base">
            Ask Me · {location.name}
          </h2>
          <p className="truncate text-[11px] text-[var(--text-secondary)]">
            English &amp; हिंदी · Text &amp; voice
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <div
            className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] p-0.5 text-[11px]"
            role="group"
            aria-label="Chat language"
          >
            {(
              [
                { id: 'auto', label: 'Auto' },
                { id: 'en', label: 'EN' },
                { id: 'hi', label: 'हिंदी' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setChatLang(opt.id)}
                className={`min-h-[30px] rounded-md px-2 py-1 font-medium transition sm:min-h-0 ${
                  chatLang === opt.id
                    ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {isSpeaking && (
            <button
              type="button"
              onClick={stopSpeaking}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent)]"
            >
              <VolumeX className="h-3 w-3" aria-hidden="true" />
              Stop
            </button>
          )}

          {isPopup && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Ask Me popup"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <div
        ref={messagesContainerRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          stickToBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 64;
        }}
        className={
          isPopup
            ? 'h-[300px] space-y-2.5 overflow-y-auto overscroll-contain p-3.5'
            : 'h-[46dvh] min-h-[240px] max-h-[420px] space-y-3 overflow-y-auto overscroll-contain p-3.5 sm:p-5'
        }
      >
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[86%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm leading-relaxed ${
                msg.role === 'user'
                  ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                  : 'border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] text-[var(--text-primary)]'
              }`}
            >
              <p>{msg.text}</p>
              {msg.viaVoice && (
                <span className="mt-1 block text-[11px] opacity-80">Asked by voice</span>
              )}
              {msg.resolvedLocation &&
                msg.resolvedLocation.name.toLowerCase() !== location.name.toLowerCase() && (
                  <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-2">
                    <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-secondary)]">
                      <MapPin className="h-3 w-3 text-[var(--accent)]" aria-hidden="true" />
                      Live data for {msg.resolvedLocation.name}
                      {msg.resolvedLocation.country ? `, ${msg.resolvedLocation.country}` : ''}
                    </span>
                    <button
                      type="button"
                      onClick={() => msg.resolvedLocation && setSelectedLocation(msg.resolvedLocation)}
                      className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent)] hover:underline"
                    >
                      Switch here
                    </button>
                  </div>
                )}
              {msg.role === 'assistant' && ttsSupported && !msg.id.startsWith('welcome') && (
                <button
                  type="button"
                  onClick={() => (isSpeaking ? stopSpeaking() : speakText(msg.text, msg.language))}
                  className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
                >
                  <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {msg.language === 'hi' ? 'सुनें' : 'Listen'}
                </button>
              )}
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex justify-start">
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] px-3.5 py-2 text-xs sm:text-sm text-[var(--text-secondary)]">
              {chatLang === 'hi'
                ? 'प्यार से ताज़ा हवा और मौसम देख रहे हैं 🌸...'
                : 'Gently checking live air & forecast ✨...'}
            </div>
          </div>
        )}
      </div>

      <div className={`border-t border-[var(--border-subtle)] ${isPopup ? 'p-3' : 'px-3.5 py-3 sm:px-5'}`}>
        <div className="no-scrollbar mb-2.5 flex flex-nowrap gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
          {starterPrompts.slice(0, isPopup ? 2 : 4).map((q) => (
            <button
              key={q}
              type="button"
              disabled={loading}
              onClick={() => void sendQuestion(q, false)}
              className="shrink-0 whitespace-nowrap rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:border-[var(--accent-border)] hover:text-[var(--text-primary)] disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>

        {voiceNote && (
          <p role="status" className="mb-2 text-xs text-[var(--high-text)]">
            {voiceNote}
          </p>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendQuestion(input, false);
          }}
          className="flex items-center gap-1.5"
        >
          <label htmlFor={inputId} className="sr-only">
            Type your question in English or Hindi
          </label>
          <input
            id={inputId}
            type="text"
            enterKeyHint="send"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              isListening
                ? chatLang === 'hi'
                  ? 'सुन रहे हैं... बोलिए'
                  : 'Listening... please speak'
                : chatLang === 'hi'
                  ? 'हिंदी या अंग्रेजी में लिखें...'
                  : 'Ask anything or compare two places...'
            }
            className="h-10 min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] px-3 text-base text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none sm:text-sm"
          />

          <button
            type="button"
            onClick={handleToggleListening}
            disabled={loading}
            aria-label={isListening ? 'Stop voice recording' : 'Ask by speaking'}
            title={speechSupported ? 'Ask by voice' : 'Voice input unsupported'}
            className={`inline-flex h-10 shrink-0 items-center justify-center gap-1 rounded-xl border px-2.5 text-xs font-medium transition ${
              isListening
                ? 'border-[var(--high-border)] bg-[var(--high-bg)] text-[var(--high-text)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface-alt)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-soft)]'
            }`}
          >
            {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4 text-[var(--accent)]" />}
            {!isPopup && (
              <span className="max-[370px]:hidden">
                {isListening ? 'Listening...' : chatLang === 'hi' ? 'बोलें' : 'Speak'}
              </span>
            )}
          </button>

          <button
            type="submit"
            disabled={loading || input.trim().length < 2}
            aria-label="Send message"
            className="inline-flex h-10 shrink-0 items-center justify-center gap-1 rounded-xl bg-[var(--accent)] px-3 text-xs font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            {!isPopup && (
              <span className="max-[370px]:hidden">{chatLang === 'hi' ? 'भेजें' : 'Send'}</span>
            )}
          </button>
        </form>
      </div>
    </section>
  );
}

/** Floating desktop bottom-right "Ask Me" launcher + interactive AI chat popup. */
export function FloatingAskMeWidget() {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus({ preventScroll: true });
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  return (
    <div className="fixed bottom-6 right-6 z-40 hidden lg:flex flex-col items-end gap-3">
      {open && (
        <div className="w-[410px] max-w-[calc(100vw-3rem)]" role="dialog" aria-label="Ask Me AI Assistant">
          <AiChatWidget
            variant="popup"
            onClose={() => {
              setOpen(false);
              triggerRef.current?.focus({ preventScroll: true });
            }}
          />
        </div>
      )}

      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label={open ? 'Close Ask Me popup' : 'Open Ask Me assistant'}
        className="inline-flex items-center gap-2 rounded-full bg-[var(--accent)] px-5 py-3 text-sm font-bold text-[var(--accent-ink)] shadow-xl transition hover:bg-[var(--accent-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
      >
        {open ? (
          <>
            <X className="h-4 w-4" aria-hidden="true" />
            <span>Close</span>
          </>
        ) : (
          <>
            <MessageCircle className="h-4 w-4" aria-hidden="true" />
            <span>Ask Me</span>
          </>
        )}
      </button>
    </div>
  );
}
