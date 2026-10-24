'use client';

// Landing page by the MUVOLT team, moved here unchanged except that its
// buttons now open the TinyFish-powered app at /app.
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { ArrowRight, ArrowUpRight, Check, ClipboardCheck, FileSearch, FileText, FolderHeart, HeartHandshake, History, ShieldCheck, Sparkles } from 'lucide-react';

function Logo({ small = false, onClick }: { small?: boolean; onClick?: () => void }) {
  return <button className={`brand ${small ? 'brand-small' : ''}`} onClick={onClick} aria-label="Raahat home">
    <span className="brand-mark"><HeartHandshake size={small ? 23 : 27} strokeWidth={1.8} /></span>
    <span>raahat<span className="brand-dot">.</span></span>
  </button>;
}

function Button({ children, variant = 'primary', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; children: ReactNode }) {
  return <button className={`button button-${variant} ${className}`} {...props}>{children}</button>;
}

function DocumentIllustration() {
  return <div className="hero-art" aria-label="Illustration: Raahat connects an insurer’s document request to a reviewed response">
    <div className="art-orbit art-orbit-one" /><div className="art-orbit art-orbit-two" />
    <div className="art-label"><span className="live-dot" /> A little less back-and-forth</div>
    <div className="paper-back"><span>FOR YOUR FAMILY</span><FolderHeart size={52} strokeWidth={1.1} /></div>
    <div className="paper-main">
      <div className="paper-top"><span className="paper-logo"><FileText size={18} /> DOCUMENT REQUEST</span><span className="paper-count">01</span></div>
      <div className="paper-lines"><i /><i /><i /></div>
      <div className="highlight-line">“Please submit the itemised<br />final hospital bill.”</div>
      <div className="paper-lines short"><i /><i /></div>
      <div className="paper-foot"><span className="mini-avatar">N</span><span>Neha’s next step<br /><strong>Now, a little clearer.</strong></span><span className="paper-tick"><Check size={19} /></span></div>
    </div>
    <div className="art-insight"><span className="insight-icon"><Sparkles size={20} /></span><div><strong>A receipt isn’t the same as a bill.</strong><p>Let’s find the breakdown they need.</p></div><ArrowUpRight size={21} /></div>
    <div className="art-proof"><ShieldCheck size={18} /><span>Nothing goes out without your say.</span></div>
    <span className="art-star" aria-hidden="true">✳</span>
  </div>;
}

export default function Landing() {
  const onStart = () => { window.location.href = '/app'; };
  const onDemo = () => { window.location.href = '/app?demo=1'; };
  const busy = false;
  return <div className="landing">
    <header className="landing-nav page-width"><Logo onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} /><nav aria-label="Main navigation"><a href="#how-it-works">How it works</a><a href="#built-with-care">Built with care</a><span className="nav-made">MADE FOR THE PEOPLE WHO CARE</span></nav><Button variant="secondary" onClick={onStart}>Get started<ArrowRight size={17} /></Button></header>
    <main>
      <section className="hero page-width">
        <div className="hero-copy"><div className="eyebrow"><span className="tiny-flower">✳</span> AFTER THE HOSPITAL, A LITTLE RAAHAT.</div><h1>A clearer next step<br />for your claim<br /><span>paperwork.</span></h1><p className="hero-description">You’ve cared for someone through treatment.<br className="desktop-break" /> We’ll help make sense of what the insurer needs next.</p><div className="hero-actions"><Button onClick={onStart} disabled={busy}>Start a response <ArrowRight size={19} /></Button><Button variant="ghost" onClick={onDemo} disabled={busy}><span className="play-icon">▶</span> Explore the demo</Button></div><div className="hero-reassurance"><ShieldCheck size={17} /><span>Clear explanations. Your approval. A record of every step.</span></div></div>
        <DocumentIllustration />
      </section>
      <section className="care-note page-width"><span className="note-icon"><HeartHandshake size={28} strokeWidth={1.5} /></span><p><strong>Treatment is over. The paperwork isn’t.</strong><br />Raahat is for the family member still figuring out a reimbursement claim after everyone comes home.</p><span className="note-tag">ONE LESS THING TO CARRY</span></section>
      <section id="how-it-works" className="how-section page-width"><div className="section-heading"><div><span className="eyebrow">FROM “WHAT DO THEY MEAN?” TO “HERE’S WHAT’S NEXT.”</span><h2>One request.<br /><span>A way forward.</span></h2></div><p>Not another insurance chatbot.<br />A focused workspace that helps you<br className="desktop-break" /> prepare, review and follow a response.</p></div><div className="how-grid">{[
        { number: '01', icon: FileSearch, title: 'Make sense of the ask.', text: 'Add the insurer’s request and your documents. See what answers the question—and what is still missing.' },
        { number: '02', icon: ClipboardCheck, title: 'Put the right pieces together.', text: 'Find the relevant pages, request a missing document, and review the exact response before anything goes out.' },
        { number: '03', icon: History, title: 'Know what happened next.', text: 'Keep the submission acknowledgement and follow the query. An upload is not the same as an approval.' },
      ].map((item) => <article className="how-card" key={item.number}><div className="how-card-top"><item.icon size={27} strokeWidth={1.4} /><span>{item.number}</span></div><h3>{item.title}</h3><p>{item.text}</p></article>)}</div></section>
      <section id="built-with-care" className="trust-section page-width"><div><span className="eyebrow">HELPFUL, WITHOUT OVERPROMISING.</span><h2>Built for clarity.<br />Not false certainty.</h2><p>Raahat helps with a document query. It cannot create a hospital record, authenticate a bill or guarantee reimbursement.</p><Button variant="secondary" onClick={onDemo} disabled={busy}>See a synthetic example <ArrowUpRight size={17} /></Button></div><div className="trust-list">{[
        ['Your review comes first', 'See the destination, message and exact attachments before approving.'],
        ['Evidence, not a confidence score', 'Read the document passage behind an explanation.'],
        ['Honest about the outcome', '“Uploaded,” “query cleared” and “claim approved” are different things.'],
      ].map(([title, detail]) => <div key={title}><span><Check size={18} /></span><p><strong>{title}</strong>{detail}</p></div>)}</div></section>
    </main><footer className="landing-footer page-width"><Logo small /><p>A little clarity. A little relief.</p><span>A MUVOLT PROJECT · PROTOTYPE</span></footer>
  </div>;
}
