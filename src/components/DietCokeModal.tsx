import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import { Check, Copy, X } from 'lucide-react';
import { uiSound } from '../engines/uiSounds';

const UPI_ID = 'aryanjohnsharma@oksbi';
const PAYEE_NAME = 'Aryan John Sharma';
const NOTE = 'Diet Coke for HushMux';
const AMOUNTS = [null, 40, 80, 150] as const;

interface DietCokeModalProps {
  open: boolean;
  onClose: () => void;
  returnFocusRef?: React.RefObject<HTMLButtonElement | null>;
}

function buildUpiUrl(amount: number | null): string {
  const params = new URLSearchParams({
    pa: UPI_ID,
    pn: PAYEE_NAME,
    tn: NOTE,
    cu: 'INR',
  });
  if (amount !== null) params.set('am', String(amount));
  return `upi://pay?${params.toString()}`;
}

export const DietCokeModal: React.FC<DietCokeModalProps> = ({
  open,
  onClose,
  returnFocusRef,
}) => {
  const [amount, setAmount] = useState<number | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  const upiUrl = useMemo(() => buildUpiUrl(amount), [amount]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void QRCode.toDataURL(upiUrl, {
      width: 560,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#141619', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [open, upiUrl]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    const triggerEl = returnFocusRef?.current;
    document.body.style.overflow = 'hidden';
    closeBtnRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        uiSound.close();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
      triggerEl?.focus();
    };
  }, [open, onClose, returnFocusRef]);

  if (!open) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(UPI_ID);
    } catch {
      const helper = document.createElement('textarea');
      helper.value = UPI_ID;
      helper.style.position = 'fixed';
      helper.style.opacity = '0';
      document.body.appendChild(helper);
      helper.select();
      document.execCommand('copy');
      document.body.removeChild(helper);
    }
    uiSound.success('subtle');
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return createPortal(
    <div
      className="upi-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upi-modal-title"
      onClick={() => {
        uiSound.close();
        onClose();
      }}
    >
      <div className="upi-card" onClick={(event) => event.stopPropagation()}>
        <div className="upi-card-header">
          <span className="upi-badge">Diet Coke Fund</span>
          <button
            ref={closeBtnRef}
            type="button"
            className="upi-close"
            aria-label="Close UPI QR code"
            onClick={() => {
              uiSound.close();
              onClose();
            }}
          >
            <X size={16} strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>

        <div className="upi-copy-block">
          <h2 id="upi-modal-title" className="upi-title">
            Buy me a Diet Coke
          </h2>
          <p className="upi-subtitle">Scan with GPay, PhonePe, Paytm, or any UPI app.</p>
        </div>

        <div className="upi-qr-frame">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={`UPI QR code for ${UPI_ID}`}
              width={220}
              height={220}
              draggable={false}
            />
          ) : (
            <div className="upi-qr-loading" aria-hidden="true" />
          )}
        </div>

        <div className="upi-amounts" role="group" aria-label="Optional amount">
          {AMOUNTS.map((value) => (
            <button
              key={value ?? 'any'}
              type="button"
              aria-pressed={amount === value}
              className={`upi-amount-chip${amount === value ? ' is-active' : ''}`}
              onClick={() => {
                uiSound.select();
                setAmount(value);
              }}
            >
              {value === null ? 'Any' : `₹${value}`}
            </button>
          ))}
        </div>

        <div className="upi-id-row">
          <code>{UPI_ID}</code>
          <button type="button" className="upi-copy-btn" onClick={() => void handleCopy()}>
            {copied ? (
              <>
                <Check size={13} strokeWidth={2} aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy size={13} strokeWidth={1.8} aria-hidden="true" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>

        <a
          className="btn btn--primary btn--full upi-open-app"
          href={upiUrl}
          onClick={() => uiSound.notify()}
        >
          Open in UPI app{amount !== null ? ` (₹${amount})` : ''}
        </a>
      </div>
    </div>,
    document.body
  );
};
