import DemoSlot from '@/components/DemoSlot';
import Faq from '@/components/Faq';
import Features from '@/components/Features';
import FinalCta from '@/components/FinalCta';
import Footer from '@/components/Footer';
import Hero from '@/components/Hero';
import Nav from '@/components/Nav';
import Privacy from '@/components/Privacy';
import VoiceDemo from '@/components/VoiceDemo';
import VoicePlayground from '@/components/VoicePlayground';

export default function Home() {
  return (
    <>
      <Nav />
      <main className="relative">
        <Hero />
        <VoiceDemo />
        <Features />
        <VoicePlayground />
        <DemoSlot />
        <Privacy />
        <Faq />
        <FinalCta />
      </main>
      <Footer />
    </>
  );
}
