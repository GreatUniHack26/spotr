import Reveal from './Reveal';

const POINTS = [
  {
    title: 'No recordings of your workout',
    body: 'Spotr listens for commands. It doesn’t keep an archive of everything said during your session.',
  },
  {
    title: 'Listening stops when you do',
    body: 'Pause, finish your workout or log out, and the microphone stops.',
  },
  {
    title: 'Voice data sharing is off',
    body: 'Helping improve recognition is optional, and switched off until you turn it on.',
  },
];

export default function Privacy() {
  return (
    <section className="relative mx-auto max-w-6xl px-5 py-28 sm:px-8 sm:py-36">
      <Reveal className="max-w-3xl">
        <p className="text-[15px] font-medium text-lime">Privacy</p>
        <h2 className="mt-3 text-[clamp(2.2rem,5.2vw,4rem)] font-semibold leading-[1.02] tracking-[-0.04em]">
          It hears your sets. Nothing else is kept.
        </h2>
      </Reveal>
      <div className="mt-16 grid gap-x-10 gap-y-12 md:grid-cols-3">
        {POINTS.map((p, i) => (
          <Reveal key={p.title} delay={i * 0.08}>
            <div className="border-t border-white/12 pt-6">
              <h3 className="text-[19px] font-semibold tracking-[-0.01em]">{p.title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-white/55">{p.body}</p>
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}
