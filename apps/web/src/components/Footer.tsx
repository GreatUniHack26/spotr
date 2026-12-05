import Image from 'next/image';

export default function Footer() {
  return (
    <footer className="relative border-t border-white/10 px-5 py-10 sm:px-8">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 text-[13px] text-white/40 sm:flex-row">
        <Image src="/wordmark.png" alt="Spotr" width={1340} height={420} className="h-5 w-auto opacity-80 mix-blend-screen" />
        <p>© {new Date().getFullYear()} Spotr</p>
      </div>
    </footer>
  );
}
