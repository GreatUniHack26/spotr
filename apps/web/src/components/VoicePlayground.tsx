'use client';

import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { parseCommand, type Unit } from '@/lib/parse-command';
import LiquidGlass from './LiquidGlass';
import Magnetic from './Magnetic';
import Reveal from './Reveal';

type LoggedSet = { id: number; exercise: string; weight: number | null; unit: Unit; reps: number | null; edited?: boolean };
type Pending = { exercise: string; weight: number; unit: Unit } | null;

type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
};

// Same phrasings the app's voice grammar understands.
const EXAMPLES = ['Start bench press', 'Sixty kilos for eight', 'Same again', 'That was 7 reps', 'Undo'];

const noSubscribe = () => () => {};
const hasSpeech = () => 'SpeechRecognition' in window || 'webkitSpeechRecognition' in window;

function fmt(s: { weight: number | null; unit: Unit; reps: number | null }) {
  const w = s.weight !== null ? `${s.weight} ${s.unit}` : 'Bodyweight';
  return s.reps !== null ? `${w} × ${s.reps}` : w;
}

export default function VoicePlayground() {
  const speech = useSyncExternalStore(noSubscribe, hasSpeech, () => false);
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState('');
  const [reply, setReply] = useState('Tap the mic and say a set, like “sixty kilos for eight”. Or tap an example.');
  const [sets, setSets] = useState<LoggedSet[]>([]);
  const [pending, setPending] = useState<Pending>(null);
  const [typed, setTyped] = useState('');
  const rec = useRef<Recognition | null>(null);
  const nextId = useRef(1);
  const [exercise, setExercise] = useState('Bench press');
  const [unit, setUnit] = useState<Unit>('kg');

  const [soundOn, setSoundOn] = useState(true);
  const turns = useRef(0);

  const handle = useCallback(
    (text: string) => {
      turns.current += 1;
      setHeard(text);
      const c = parseCommand(text);
      const last = sets.at(-1);

      if (c.kind === 'start') {
        setExercise(c.exercise);
        setPending(null);
        return setReply(`Start ${c.exercise}.`);
      }
      if (c.kind === 'set') {
        const ex = c.exercise ?? exercise;
        const u = c.unit ?? unit;
        setExercise(ex);
        setUnit(u);
        // Only reps, and we were waiting for them.
        if (pending && c.weight === null && c.reps !== null) {
          const s = { id: nextId.current++, exercise: pending.exercise, weight: pending.weight, unit: pending.unit, reps: c.reps };
          setSets((xs) => [...xs, s]);
          setPending(null);
          setReply(`Logged ${s.reps} reps at ${s.weight} ${s.unit}.`);
          return;
        }
        // Weight but no reps: ask instead of guessing.
        if (c.weight !== null && c.reps === null) {
          setPending({ exercise: ex, weight: c.weight, unit: u });
          setReply(`Did you mean: Log ${c.weight} ${u}? How many reps?`);
          return;
        }
        const s = {
          id: nextId.current++,
          exercise: ex,
          weight: c.weight ?? last?.weight ?? null,
          unit: u,
          reps: c.reps,
        };
        setSets((xs) => [...xs, s]);
        setPending(null);
        setReply(s.reps !== null && s.weight !== null ? `Logged ${s.reps} reps at ${s.weight} ${s.unit}.` : `Logged ${fmt(s)}.`);
        return;
      }
      if (c.kind === 'repeat') {
        if (!last) return setReply('Nothing to repeat yet. Log a set first.');
        setSets((xs) => [...xs, { ...last, id: nextId.current++, edited: false }]);
        return setReply(`Repeat last set: ${fmt(last)}.`);
      }
      if (c.kind === 'edit') {
        if (!last) return setReply('Nothing to change yet.');
        const changed = { ...last, weight: c.weight ?? last.weight, reps: c.reps ?? last.reps, edited: true };
        setSets((xs) => [...xs.slice(0, -1), changed]);
        return setReply(`Correct to ${fmt(changed)}.`);
      }
      if (c.kind === 'undo') {
        if (pending) {
          setPending(null);
          return setReply('Cancelled.');
        }
        if (!last) return setReply('Nothing to undo.');
        setSets((xs) => xs.slice(0, -1));
        return setReply('Undo last action.');
      }
      if (c.kind === 'rest') {
        const m = Math.floor(c.seconds / 60);
        const sec = c.seconds % 60;
        return setReply(`Resting ${m ? `${m} min` : ''}${m && sec ? ' ' : ''}${sec ? `${sec} s` : ''}. I’ll tell you when.`);
      }
      if (c.kind === 'confirm') {
        if (pending && !c.yes) {
          setPending(null);
          return setReply('Cancelled.');
        }
        return setReply(pending ? 'How many reps?' : 'Got it.');
      }
      setReply('I didn’t recognize that. Please try again.');
    },
    [sets, pending, exercise, unit],
  );

  // Keep the latest handler for the recognition callbacks.
  const handleRef = useRef(handle);
  useEffect(() => {
    handleRef.current = handle;
  }, [handle]);

  function toggleMic() {
    if (listening) {
      rec.current?.stop();
      return;
    }
    const Ctor = (window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition })
      .SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition: new () => Recognition }).webkitSpeechRecognition;
    const r = new Ctor();
    r.lang = 'en-GB';
    r.interimResults = true;
    r.continuous = false;
    r.onresult = (e) => {
      const res = e.results[e.results.length - 1];
      const text = res[0].transcript;
      if (res.isFinal) handleRef.current(text);
      else setHeard(text);
    };
    r.onerror = (e) => {
      setReply(e.error === 'not-allowed' ? 'Microphone blocked. You can type instead.' : 'Didn’t hear anything. Try again.');
    };
    r.onend = () => setListening(false);
    rec.current = r;
    setHeard('');
    setListening(true);
    r.start();
  }

  useEffect(() => () => rec.current?.abort(), []);

  // Answer like the app: a confident log just beeps; questions and corrections are spoken.
  useEffect(() => {
    if (!soundOn || turns.current === 0) return;
    if (/^Logged|^Repeat last set/.test(reply)) {
      const beep = new Audio('/sounds/command-beep.wav');
      beep.volume = 0.6;
      void beep.play().catch(() => {});
      return;
    }
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(reply);
    u.lang = 'en-GB';
    u.rate = 1.05;
    window.speechSynthesis.speak(u);
  }, [reply, soundOn]);

  return (
    <section id="try" className="relative mx-auto max-w-6xl scroll-mt-24 px-5 py-28 sm:px-8 sm:py-40">
      <div className="grid gap-14 lg:grid-cols-[1fr_1fr] lg:gap-20">
        <Reveal>
          <p className="text-[15px] font-medium text-lime">Try it now</p>
          <h2 className="mt-3 text-[clamp(2.2rem,5.2vw,4rem)] font-semibold leading-[1.02] tracking-[-0.04em]">Say a set out loud.</h2>
          <p className="mt-5 max-w-md text-[17px] leading-relaxed text-white/55">
            A small taste of how Spotr understands you. Leave the reps off and it asks. Change your mind and it corrects.
          </p>

          <div className="mt-10 flex items-center gap-6">
            {speech ? (
              <Magnetic>
                <button
                  type="button"
                  onClick={toggleMic}
                  aria-pressed={listening}
                  aria-label={listening ? 'Stop listening' : 'Start listening'}
                  className={`relative grid h-20 w-20 place-items-center rounded-full transition-colors ${listening ? 'bg-lime text-black' : 'bg-white text-black hover:bg-lime'}`}
                >
                  {listening && (
                    <motion.span
                      className="absolute inset-0 rounded-full border border-lime"
                      animate={{ scale: [1, 1.6], opacity: [0.8, 0] }}
                      transition={{ duration: 1.4, repeat: Infinity, ease: 'easeOut' }}
                    />
                  )}
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                    <rect x="9" y="3" width="6" height="11" rx="3" />
                    <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
                  </svg>
                </button>
              </Magnetic>
            ) : null}
            <form
              className="flex-1"
              onSubmit={(e) => {
                e.preventDefault();
                if (typed.trim()) handle(typed.trim());
                setTyped('');
              }}
            >
              <label htmlFor="try-input" className="sr-only">
                Type a command
              </label>
              <input
                id="try-input"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                placeholder={speech ? 'or type it here' : 'Type a set, e.g. squat 100 kg 5 reps'}
                className="w-full border-b border-white/15 bg-transparent py-3 text-[17px] text-white placeholder:text-white/35 focus:border-lime focus:outline-none"
              />
            </form>
          </div>

          <div className="mt-8 flex flex-wrap gap-2">
            {EXAMPLES.map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => handle(ex)}
                className="rounded-full border border-white/12 px-3.5 py-1.5 text-[13px] text-white/65 transition-colors hover:border-white/30 hover:text-white"
              >
                “{ex}”
              </button>
            ))}
          </div>
          {speech && <p className="mt-6 text-[12px] text-white/35">The mic is optional and uses your browser’s speech service (Google’s, in Chrome). This is a simulation; nothing is sent to Spotr.</p>}
        </Reveal>

        <Reveal delay={0.1}>
          <LiquidGlass radius={32} className="p-6 sm:p-8">
            <div className="min-h-[3.5rem]">
              <div className="flex items-center justify-between">
                <p className="text-[13px] text-white/40">{listening ? 'Listening…' : 'You said'}</p>
                <button
                  type="button"
                  onClick={() => {
                    if (soundOn && 'speechSynthesis' in window) window.speechSynthesis.cancel();
                    setSoundOn((v) => !v);
                  }}
                  aria-pressed={soundOn}
                  className="flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] text-white/50 transition-colors hover:bg-white/5 hover:text-white"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M11 5L6 9H3v6h3l5 4V5z" />
                    {soundOn ? <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" /> : <path d="M22 9l-6 6M16 9l6 6" />}
                  </svg>
                  {soundOn ? 'Sound on' : 'Sound off'}
                </button>
              </div>
              <p className="mt-1 text-[22px] font-semibold tracking-[-0.02em]">{heard ? `“${heard}”` : '—'}</p>
            </div>
            <AnimatePresence mode="wait">
              <motion.div
                key={reply}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.25 }}
                className={`mt-5 rounded-2xl px-4 py-3 text-[15px] ${pending ? 'bg-lime/12 text-lime ring-1 ring-lime/30' : 'bg-white/[0.05] text-white/80'}`}
              >
                {reply}
              </motion.div>
            </AnimatePresence>

            <div className="mt-6 border-t border-white/10 pt-5">
              <div className="flex items-baseline justify-between">
                <p className="text-[17px] font-semibold">{sets.at(-1)?.exercise ?? exercise}</p>
                <p className="text-[13px] tabular-nums text-white/40">
                  {sets.length} {sets.length === 1 ? 'set' : 'sets'}
                </p>
              </div>
              <ul className="mt-3 space-y-2">
                <AnimatePresence initial={false}>
                  {sets.slice(-5).map((s, i, arr) => (
                    <motion.li
                      key={s.id}
                      layout
                      initial={{ opacity: 0, y: 12, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, x: -20 }}
                      transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                      className="flex items-center justify-between rounded-xl bg-white/[0.05] px-4 py-2.5 text-[15px]"
                    >
                      <span className="tabular-nums text-white/45">Set {sets.length - arr.length + i + 1}</span>
                      <motion.span
                        key={fmt(s)}
                        initial={{ color: '#b4f22e' }}
                        animate={{ color: '#f5f5f7' }}
                        transition={{ duration: 1.2 }}
                        className="font-semibold tabular-nums"
                      >
                        {fmt(s)}
                      </motion.span>
                    </motion.li>
                  ))}
                </AnimatePresence>
                {sets.length === 0 && <li className="rounded-xl border border-dashed border-white/12 px-4 py-2.5 text-[15px] text-white/35">No sets yet</li>}
              </ul>
            </div>
          </LiquidGlass>
        </Reveal>
      </div>
    </section>
  );
}
