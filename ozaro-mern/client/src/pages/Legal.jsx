import React, { useLayoutEffect, useRef } from 'react';
import { gsap, reduced, revealLines, themeTriggers } from '../motion.js';
import { useContent, useTransition, useSeo, Words, TLink, mailLink, telLink, isPlaceholder } from '../site.jsx';

const DOCS = [['privacy', '/privacy', 'Privacy Policy'], ['terms', '/terms', 'Terms of Use'], ['disclaimer', '/disclaimer', 'Medical Disclaimer']];

function formatLegalText(text, settings) {
  if (!text) return '';
  let res = text;
  const email = (!isPlaceholder(settings?.email) && settings.email) ? settings.email : '';
  const brand = (!isPlaceholder(settings?.brand) && settings.brand) ? settings.brand : 'Ozora Zylife';
  const address = (!isPlaceholder(settings?.address) && settings.address) ? settings.address : '';
  
  // Extract city from address if available (e.g. "Plot 42, Ahmedabad, Gujarat" -> "Ahmedabad")
  let city = '';
  if (address) {
    const parts = address.split(',').map(p => p.trim()).filter(Boolean);
    if (parts.length >= 2) city = parts[parts.length - 2];
    else if (parts.length === 1) city = parts[0];
  }

  if (email) {
    res = res.replace(/\[email address\]/gi, email);
    res = res.replace(/\[contact email\]/gi, email);
  }
  if (city) {
    res = res.replace(/\[city\]/gi, city);
    res = res.replace(/\[city,\s*state\]/gi, address);
  } else if (address) {
    res = res.replace(/\[city\]/gi, address);
  }

  return res;
}

export default function Legal({ doc }) {
  const legal = useContent('legal');
  const settings = useContent('settings');
  const d = legal[doc];
  useSeo(d.seoTitle, d.intro?.slice(0, 155));
  const root = useRef(null);
  const { pageReady } = useTransition();

  const email = (!isPlaceholder(settings?.email) && settings.email) ? settings.email : null;
  const phone = (!isPlaceholder(settings?.phone) && settings.phone) ? settings.phone : null;
  const address = (!isPlaceholder(settings?.address) && settings.address) ? settings.address : null;

  useLayoutEffect(() => {
    const el = root.current;
    const ctx = gsap.context(() => {
      const words = el.querySelectorAll('.phead h1 .wm > span');
      if (!reduced) gsap.set(words, { yPercent: 110 });
      revealLines(el.querySelector('.legal'));
      if (!reduced) gsap.from(el.querySelectorAll('.legal__sec'), { y: 40, opacity: 0, stagger: 0.08, duration: 1, ease: 'expo.out', scrollTrigger: { trigger: '.legal', start: 'top 85%' } });
      themeTriggers(el);
    }, el);
    pageReady(() => ctx.add(() => { if (!reduced) gsap.to(el.querySelectorAll('.phead h1 .wm > span'), { yPercent: 0, stagger: 0.06, duration: 1.2, ease: 'expo.out' }); }));
    return () => ctx.revert();
  }, [doc]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div ref={root} key={doc}>
      <section className="phead phead--sm" data-theme="light">
        <p className="label"><span className="dot" />&nbsp; Legal</p>
        <Words as="h1" text={d.title} />
        {d.updated && <p className="label" style={{ marginTop: '1.5rem' }}>Last updated: {d.updated}</p>}
      </section>
      <section className="legal" data-theme="light">
        <nav className="legal__nav" aria-label="Legal documents">
          {DOCS.map(([k, to, label]) => <TLink key={k} to={to} className={k === doc ? 'is-on' : ''}>{label}</TLink>)}
        </nav>
        <article className="legal__body">
          <p className="lede">{formatLegalText(d.intro, settings)}</p>
          {(d.sections || []).map((s, i) => (
            <div className="legal__sec" key={i}>
              <h2>{s.title}</h2>
              <p>{formatLegalText(s.text, settings)}</p>
            </div>
          ))}

          {(email || phone || address) && (
            <div className="legal__contact-card">
              <h3>Official Contact Information</h3>
              <p className="amuted">For inquiries, verification, or questions regarding our {d.title}:</p>
              <dl className="legal__contact-dl">
                {address && (
                  <div>
                    <dt>Registered Address</dt>
                    <dd>{address}</dd>
                  </div>
                )}
                {phone && (
                  <div>
                    <dt>Phone</dt>
                    <dd><a href={telLink(settings) || `tel:${phone}`}>{phone}</a></dd>
                  </div>
                )}
                {email && (
                  <div>
                    <dt>Email</dt>
                    <dd><a href={mailLink(settings) || `mailto:${email}`}>{email}</a></dd>
                  </div>
                )}
              </dl>
            </div>
          )}
        </article>
      </section>
    </div>
  );
}
