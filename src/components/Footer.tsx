import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Code2, Star } from 'lucide-react';
import { uiSound } from '../engines/uiSounds';

const REPO_URL = 'https://github.com/aryanjohnsharma/hushmux';

export const Footer: React.FC = () => {
  const footerRef = useRef<HTMLElement | null>(null);
  const [state, setState] = useState<'visible' | 'pending'>('visible');

  useEffect(() => {
    const el = footerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    // Only arm the scroll reveal when the footer starts below the viewport
    if (el.getBoundingClientRect().top > window.innerHeight * 0.92) {
      setState('pending');
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setState('visible');
        }
      },
      { threshold: 0.08 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div id="about" className="footer-shell">
      <footer
        ref={footerRef}
        className={`site-footer${state === 'pending' ? ' is-pending' : ' is-visible'}`}
        aria-label="HushMux footer"
      >
        {/* Subtle acoustic topographic contour lines */}
        <svg
          className="footer-contours"
          viewBox="0 0 1440 420"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
        >
          <path d="M-80 280 C 120 140, 260 360, 480 210 C 680 70, 920 340, 1180 180 C 1320 90, 1440 160, 1540 110" />
          <path d="M-80 350 C 160 200, 320 420, 560 250 C 780 95, 980 390, 1260 220 C 1380 150, 1460 230, 1540 190" />
          <path d="M-80 140 C 140 60, 310 210, 540 110 C 760 15, 990 190, 1240 80 C 1360 30, 1460 80, 1540 45" />
          <path d="M-60 420 C 190 290, 390 460, 640 310 C 890 160, 1080 420, 1340 270 C 1420 220, 1490 260, 1540 250" />
        </svg>

        {/* Floating brand badge straddling the curved top seam (accent-filled mask like the inspo) */}
        <div className="footer-badge" aria-hidden="true">
          <span className="footer-badge-mark" />
        </div>

        <div className="footer-inner">
          <div className="footer-center">
            <h2 className="footer-title">HushMux</h2>
            <p className="footer-tagline">Shipped with ❤️ by Aryan</p>
            <div className="footer-ctas">
              <a
                href={REPO_URL}
                target="_blank"
                rel="noreferrer"
                className="footer-btn footer-btn--primary"
                onClick={() => uiSound.click()}
              >
                <Star size={16} strokeWidth={1.8} aria-hidden="true" />
                <span>Star on GitHub</span>
              </a>
              <a
                href={`${REPO_URL}#readme`}
                target="_blank"
                rel="noreferrer"
                className="footer-btn footer-btn--secondary"
                onClick={() => uiSound.click()}
              >
                <Code2 size={16} strokeWidth={1.6} aria-hidden="true" />
                <span>View source</span>
              </a>
            </div>
          </div>

          <div className="footer-grid">
            <div className="footer-col footer-col--left">
              <span className="footer-col-title">Connect</span>
              <div className="footer-links-row">
                <div className="footer-meta-copy">
                  <p>Built for creators, podcasters, and privacy-first workflows.</p>
                  <p>Zero uploads. Everything runs on your device.</p>
                </div>
                <ul className="footer-link-list">
                  <li>
                    <a href="https://github.com/aryanjohnsharma" target="_blank" rel="noreferrer">
                      <span>GitHub</span>
                      <ArrowUpRight size={14} strokeWidth={1.6} aria-hidden="true" />
                    </a>
                  </li>
                  <li>
                    <a href="https://x.com/aryanjohnsharma" target="_blank" rel="noreferrer">
                      <span>X</span>
                      <ArrowUpRight size={14} strokeWidth={1.6} aria-hidden="true" />
                    </a>
                  </li>
                  <li>
                    <a href="https://aryanjohnsharma.github.io" target="_blank" rel="noreferrer">
                      <span>Website</span>
                      <ArrowUpRight size={14} strokeWidth={1.6} aria-hidden="true" />
                    </a>
                  </li>
                </ul>
              </div>
            </div>

            <div className="footer-col footer-col--right">
              <span className="footer-col-title">Quick links</span>
              <div className="footer-quick-grid">
                <a href="#top" onClick={(e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
                  Back to top
                </a>
                <a href={REPO_URL} target="_blank" rel="noreferrer">
                  GitHub repo
                </a>
                <a href={`${REPO_URL}/issues`} target="_blank" rel="noreferrer">
                  Report an issue
                </a>
                <a href="https://github.com/Rikorose/DeepFilterNet" target="_blank" rel="noreferrer">
                  DeepFilterNet3
                </a>
                <a href="https://github.com/modelscope/ClearerVoice-Studio" target="_blank" rel="noreferrer">
                  ClearerVoice
                </a>
                <a href={`${REPO_URL}/stargazers`} target="_blank" rel="noreferrer">
                  Stargazers
                </a>
              </div>
            </div>
          </div>

          <div className="footer-bottom">
            <span className="footer-local-note">100% browser-side audio &amp; video cleanup</span>
            <div className="footer-legal-pill">
              <span>Apache-2.0 / MIT models</span>
              <span>© {new Date().getFullYear()} Aryan Sharma</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
};
