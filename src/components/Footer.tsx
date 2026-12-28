import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Star, User } from 'lucide-react';
import { uiSound } from '../engines/uiSounds';
import { DietCokeModal } from './DietCokeModal';

const REPO_URL = 'https://github.com/aryanjohnsharma/hushmux';
const ABOUT_ME_URL = 'https://aryanjohnsharma.github.io';
const SRT_SIDECAR_URL = 'https://srtsidecar.vercel.app';

/** Minimal silver/red-stripe Diet Coke can icon */
const DietCokeIcon: React.FC = () => (
  <svg
    width="15"
    height="15"
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
    className="diet-coke-icon"
  >
    <rect x="6" y="3" width="12" height="18" rx="2.5" fill="#e6e7eb" stroke="#9ea3ad" strokeWidth="1.2" />
    <path d="M6.6 4.8h10.8" stroke="#c3c7cf" strokeWidth="1.4" />
    <path d="M6 10.5c3.5-1.4 8.5 1.4 12 0v3.2c-3.5 1.4-8.5-1.4-12 0v-3.2Z" fill="#d9252d" />
    <path d="M6.6 19.2h10.8" stroke="#c3c7cf" strokeWidth="1.4" />
  </svg>
);

export const Footer: React.FC = () => {
  const footerRef = useRef<HTMLElement | null>(null);
  const dietCokeBtnRef = useRef<HTMLButtonElement | null>(null);
  const [state, setState] = useState<'visible' | 'pending'>('visible');
  const [upiOpen, setUpiOpen] = useState(false);

  useEffect(() => {
    const el = footerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    if (el.getBoundingClientRect().top > window.innerHeight * 0.98) {
      setState('pending');
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setState('visible');
        }
      },
      { threshold: 0.05 }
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
        {/* Subtle acoustic contour lines */}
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

        {/* Accent-masked brand badge straddling the curved top seam */}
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
                href={ABOUT_ME_URL}
                target="_blank"
                rel="noreferrer"
                className="footer-btn footer-btn--secondary"
                onClick={() => uiSound.click()}
              >
                <User size={16} strokeWidth={1.6} aria-hidden="true" />
                <span>About Me</span>
              </a>
              <button
                ref={dietCokeBtnRef}
                type="button"
                className="footer-btn footer-btn--secondary"
                onClick={() => {
                  uiSound.open();
                  setUpiOpen(true);
                }}
              >
                <DietCokeIcon />
                <span>Buy me a Diet Coke</span>
              </button>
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
                    <a href={ABOUT_ME_URL} target="_blank" rel="noreferrer">
                      <span>Website</span>
                      <ArrowUpRight size={14} strokeWidth={1.6} aria-hidden="true" />
                    </a>
                  </li>
                </ul>
              </div>
            </div>

            <div className="footer-col footer-col--right">
              <span className="footer-col-title">Featured project</span>
              <a
                href={SRT_SIDECAR_URL}
                target="_blank"
                rel="noreferrer"
                className="featured-project"
                onClick={() => uiSound.click()}
              >
                <span className="featured-project-logo" aria-hidden="true">
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 220 120"
                    role="img"
                    aria-label="SRT Sidecar"
                    className="featured-project-svg"
                  >
                    <text
                      x="110"
                      y="54"
                      textAnchor="middle"
                      fill="currentColor"
                      fontFamily="Arial, Helvetica, sans-serif"
                      fontSize="52"
                      fontWeight="700"
                      letterSpacing="-2"
                    >
                      SRT
                    </text>
                    <text
                      x="110"
                      y="102"
                      textAnchor="middle"
                      fill="currentColor"
                      fillOpacity="0.72"
                      fontFamily="Arial, Helvetica, sans-serif"
                      fontSize="40"
                      fontWeight="500"
                      letterSpacing="-1"
                    >
                      Sidecar
                    </text>
                  </svg>
                </span>
                <div className="featured-project-body">
                  <span className="featured-project-name">
                    <span>SRT Sidecar</span>
                    <ArrowUpRight size={14} strokeWidth={1.7} aria-hidden="true" />
                  </span>
                  <span className="featured-project-desc">
                    Local-first AI subtitle generator for customizable SRT captions.
                  </span>
                </div>
              </a>
            </div>
          </div>

          <div className="footer-bottom">
            <span className="footer-local-note">100% browser-side audio &amp; video cleanup</span>
            <a
              href={ABOUT_ME_URL}
              target="_blank"
              rel="noreferrer"
              className="footer-legal-pill"
              onClick={() => uiSound.click()}
            >
              <span>© {new Date().getFullYear()} Aryan Sharma</span>
              <ArrowUpRight size={13} strokeWidth={1.7} aria-hidden="true" />
            </a>
          </div>
        </div>
      </footer>

      <DietCokeModal
        open={upiOpen}
        onClose={() => setUpiOpen(false)}
        returnFocusRef={dietCokeBtnRef}
      />
    </div>
  );
};
