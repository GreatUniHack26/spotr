import FloatingBubble from './FloatingBubble';
import Reveal from './Reveal';
import WaitlistForm from './WaitlistForm';

export default function FinalCta() {
  return (
    <section id="join" className="relative scroll-mt-10 overflow-hidden px-5 py-32 sm:px-8 sm:py-48">
      <div
        className="pointer-events-none absolute bottom-[-40%] left-1/2 h-[70vh] w-[110vw] -translate-x-1/2 rounded-[50%] bg-[radial-gradient(closest-side,rgba(180,242,46,0.16),transparent)]"
        aria-hidden
      />
      <Reveal className="relative mx-auto max-w-3xl text-center">
        <FloatingBubble />
        <h2 className="text-[clamp(2.6rem,7vw,5.6rem)] font-semibold leading-[0.98] tracking-[-0.045em]">
          Your next PR,
          <br />
          <span className="text-lime">logged hands-free.</span>
        </h2>
        <p className="mx-auto mt-6 max-w-sm text-[17px] text-white/55">
          Early access opens in small waves. Get on the list for the first one.
        </p>
        <div className="mt-10">
          <WaitlistForm align="center" />
        </div>
      </Reveal>
    </section>
  );
}
