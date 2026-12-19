'use client';

import { useEffect } from 'react';
import dynamic from 'next/dynamic';
import { About, ContactBlock, Footer, GitHubLive, Journey, Marquee, Nav, Toolbox, WorkGrid } from '@/components/v3/Sections';
import { AskAI, MonkeyPanel } from '@/components/v3/Widgets';
import { logVisit } from '@/lib/track';

// WebGL layers are client-only.
const ClayHero = dynamic(() => import('@/components/v3/ClayHero'), { ssr: false, loading: () => <section className="hero" id="top" /> });
const Pets = dynamic(() => import('@/components/v3/Pets'), { ssr: false });

export default function Home() {
  useEffect(() => {
    // Visit analytics → this site's own backend (feeds the admin console).
    logVisit();

    // Reveal-on-scroll. Trigger on the first pixels entering the screen (not a % of the
    // section): on phones some sections are taller than 8 screens, so a ratio never fires.
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
    }), { threshold: 0, rootMargin: '0px 0px -8% 0px' });
    document.querySelectorAll('.sec').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  return (
    <main className="site">
      <Nav />
      <ClayHero />
      <Marquee />
      <About />
      <WorkGrid />
      <Journey />
      <Toolbox />
      <GitHubLive />
      <ContactBlock />
      <Footer />
      <AskAI />
      <MonkeyPanel />
      <Pets />
    </main>
  );
}
