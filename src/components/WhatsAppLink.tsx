import {AlertTriangle, X} from 'lucide-react';
import {useState} from 'react';
import type {MouseEvent, ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {validateAndBuildWhatsAppUrl} from '../services/api';

interface WhatsAppLinkProps {
  phone: string;
  message?: string;
  recipientLabel?: string;
  className?: string;
  title?: string;
  children: ReactNode;
  onInvalidPhone?: (warningMessage: string) => void;
}

export function WhatsAppLink({
  phone,
  message = '',
  recipientLabel = 'Penerima',
  className = '',
  title,
  children,
  onInvalidPhone,
}: WhatsAppLinkProps) {
  const [warningOpen, setWarningOpen] = useState(false);

  const result = validateAndBuildWhatsAppUrl(phone, message);

  const handleClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (!result.valid) {
      e.preventDefault();
      e.stopPropagation();
      setWarningOpen(true);
      if (onInvalidPhone && result.warning) {
        onInvalidPhone(result.warning);
      }
    }
  };

  return (
    <>
      <a
        href={result.valid ? result.url : '#whatsapp-invalid'}
        target={result.valid ? '_blank' : undefined}
        rel={result.valid ? 'noreferrer' : undefined}
        title={title}
        onClick={handleClick}
        className={className}
      >
        {children}
      </a>

      {warningOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
          >
            <div className="w-full max-w-sm rounded-2xl border border-amber-300 bg-white p-5 shadow-2xl dark:border-amber-800 dark:bg-slate-900">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5 text-amber-700 dark:text-amber-400">
                  <AlertTriangle className="h-5 w-5 shrink-0" />
                  <h3 className="text-base font-bold">Nomor WhatsApp Tidak Valid</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setWarningOpen(false)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  aria-label="Tutup peringatan"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-3 space-y-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                <p>
                  Tidak dapat membuka WhatsApp untuk <strong>{recipientLabel}</strong> karena panjang nomor tidak memenuhi syarat <strong>10–15 digit</strong>.
                </p>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 space-y-1">
                  <div>Input awal: {phone || '(kosong)'}</div>
                  <div>
                    Hasil normalisasi: {result.normalizedPhone || '(kosong)'} (
                    {result.normalizedPhone.length} digit)
                  </div>
                </div>
                <p>
                  Pastikan nomor HP diawali <span className="font-mono">08</span>,{' '}
                  <span className="font-mono">628</span>, atau <span className="font-mono">8</span>{' '}
                  dan memiliki panjang 10 hingga 15 digit sebelum membuka WhatsApp.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setWarningOpen(false)}
                className="mt-4 flex min-h-[42px] w-full items-center justify-center rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-700 dark:hover:bg-blue-800 cursor-pointer"
              >
                Mengerti &amp; Tutup
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
