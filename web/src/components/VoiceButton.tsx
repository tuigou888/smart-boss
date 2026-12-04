import { useEffect, useRef, useState } from 'react';
import { Loader2, Mic, MicOff, Send, X } from 'lucide-react';
import { api } from '../api';
import { createRecognizer, speak, speechSupported } from '../utils';

interface Turn {
  id: number;
  said: string;
  reply: string;
  projectId?: string;
}

export function VoiceButton({ onOpenProject }: { onOpenProject: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [listening, setListening] = useState(false);
  const [alwaysOn, setAlwaysOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [error, setError] = useState('');
  const recognizerRef = useRef<ReturnType<typeof createRecognizer>>(null);
  const alwaysOnRef = useRef(false);
  const turnId = useRef(0);

  alwaysOnRef.current = alwaysOn;

  const send = async (text: string) => {
    const said = text.trim();
    if (!said) return;
    setBusy(true);
    setError('');
    try {
      const res = await api.voice(said);
      setTurns((prev) => [
        ...prev.slice(-4),
        { id: ++turnId.current, said, reply: res.reply, projectId: res.result?.projectId },
      ]);
      speak(res.reply);
      setInput('');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const stop = () => {
    recognizerRef.current?.stop();
    recognizerRef.current = null;
    setListening(false);
  };

  const start = (continuous: boolean) => {
    const recognizer = createRecognizer();
    if (!recognizer) {
      setError('这个浏览器不支持语音识别，用下面的输入框也一样。');
      return;
    }
    recognizer.continuous = continuous;
    recognizer.onresult = (event: any) => {
      const transcript = event.results[event.results.length - 1][0].transcript as string;
      if (!continuous) {
        stop();
        send(transcript);
        return;
      }
      const wake = transcript.indexOf('管家');
      if (wake >= 0) send(transcript.slice(wake + 2));
    };
    recognizer.onerror = () => setListening(false);
    recognizer.onend = () => {
      if (alwaysOnRef.current && recognizerRef.current) {
        try {
          recognizer.start();
        } catch {
          setListening(false);
        }
      } else {
        setListening(false);
      }
    };
    recognizerRef.current = recognizer;
    recognizer.start();
    setListening(true);
  };

  useEffect(() => () => stop(), []);

  const toggleAlwaysOn = () => {
    if (alwaysOn) {
      setAlwaysOn(false);
      stop();
    } else {
      setAlwaysOn(true);
      start(true);
    }
  };

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="fixed right-5 bottom-20 md:bottom-6 h-13 w-13 rounded-full bg-cyan text-ink grid place-items-center glow hover:brightness-110"
        title="跟管家说话"
      >
        <Mic className="h-5 w-5" />
      </button>

      {open && (
        <div className="fixed inset-0 z-50 bg-ink/70 backdrop-blur-sm flex items-end md:items-center justify-center p-4">
          <div className="panel w-full max-w-lg p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-medium">跟管家说话</div>
                <div className="text-xs text-muted">可以说：明天上午九点提醒我交周报 / 采购项目进展怎么样 / 催一下老王</div>
              </div>
              <button
                onClick={() => {
                  setOpen(false);
                  setAlwaysOn(false);
                  stop();
                }}
                className="p-1.5 rounded-lg border hairline text-muted hover:text-ink-text"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2 max-h-60 overflow-y-auto">
              {turns.length === 0 && <div className="text-xs text-muted">还没有对话。</div>}
              {turns.map((turn) => (
                <div key={turn.id} className="space-y-1">
                  <div className="text-xs text-muted">你：{turn.said}</div>
                  <div className="rounded-lg border border-cyan/30 bg-cyan/5 p-2.5 text-sm">{turn.reply}</div>
                  {turn.projectId && (
                    <button
                      onClick={() => {
                        onOpenProject(turn.projectId!);
                        setOpen(false);
                      }}
                      className="text-xs text-cyan hover:underline"
                    >
                      打开项目 →
                    </button>
                  )}
                </div>
              ))}
              {busy && (
                <div className="flex items-center gap-2 text-xs text-muted">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> 管家正在处理…
                </div>
              )}
            </div>

            {error && <div className="text-xs text-amber">{error}</div>}

            <div className="flex gap-2">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && send(input)}
                placeholder="也可以直接打字"
                className="flex-1 rounded-lg bg-ink/70 border hairline px-3 py-2 text-sm outline-none focus:border-cyan/60"
              />
              <button
                onClick={() => send(input)}
                disabled={busy || !input.trim()}
                className="px-3 rounded-lg bg-cyan text-ink disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
              </button>
            </div>

            {speechSupported() && (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => (listening && !alwaysOn ? stop() : start(false))}
                  className={`flex-1 inline-flex items-center justify-center gap-2 py-2.5 rounded-lg border text-sm ${
                    listening && !alwaysOn ? 'border-cyan text-cyan bg-cyan/10' : 'hairline text-muted hover:text-ink-text'
                  }`}
                >
                  {listening && !alwaysOn ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  {listening && !alwaysOn ? '正在听…点此停止' : '按一下，说一句'}
                </button>
                <button
                  onClick={toggleAlwaysOn}
                  className={`px-3 py-2.5 rounded-lg border text-xs ${
                    alwaysOn ? 'border-cyan text-cyan bg-cyan/10' : 'hairline text-muted hover:text-ink-text'
                  }`}
                  title="页面开着时一直听，喊「管家」加指令"
                >
                  {alwaysOn ? '常驻聆听中' : '常驻聆听'}
                </button>
              </div>
            )}

            <p className="text-[11px] text-muted leading-relaxed">
              网页端只有页面开着时才能听。手机息屏后要直接唤醒，用 Android 端的唤醒服务。
            </p>
          </div>
        </div>
      )}
    </>
  );
}
