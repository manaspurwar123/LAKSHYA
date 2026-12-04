import React, { useState } from 'react';
import { AlertTriangle, ExternalLink, Play, ShieldCheck, X } from 'lucide-react';
import { QRLinkInfo } from '../types/lakshya';

interface QrVideoModalProps {
  qrLink: QRLinkInfo;
  questionNumber: string;
  onClose: () => void;
}

function getYoutubeEmbedUrl(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.hostname.includes('youtu.be')) {
      const id = u.pathname.replace('/', '');
      return id ? `https://www.youtube-nocookie.com/embed/${id}` : null;
    }
    if (u.hostname.includes('youtube.com')) {
      const v = u.searchParams.get('v');
      if (v) return `https://www.youtube-nocookie.com/embed/${v}`;
      if (u.pathname.startsWith('/embed/')) return url;
    }
  } catch {
    return null;
  }
  return null;
}

export const QrVideoModal: React.FC<QrVideoModalProps> = ({ qrLink, questionNumber, onClose }) => {
  const [confirmedExternal, setConfirmedExternal] = useState(false);
  const embedUrl = qrLink.sourceType === 'youtube' ? getYoutubeEmbedUrl(qrLink.url) : null;
  const isSafeHttp = /^https?:\/\//i.test(qrLink.url);

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="bg-[var(--lakshya-surface)] border border-[var(--lakshya-border)] rounded-2xl max-w-2xl w-full overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--lakshya-border)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <Play className="w-4 h-4 text-[var(--lakshya-accent)] shrink-0" />
            <h3 className="font-display font-semibold text-base truncate">
              Original QR Solution — {questionNumber}
            </h3>
          </div>
          <button
            onClick={onClose}
            aria-label="Close video solution modal"
            className="p-1.5 rounded-lg hover:bg-[var(--lakshya-surface-muted)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {!qrLink.isSafe && (
            <div className="flex items-start gap-3 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">Unverified or Non-HTTPS QR Payload</div>
                <p className="mt-0.5">
                  LAKSHYA never auto-executes arbitrary QR commands. Inspect the extracted destination carefully before proceeding.
                </p>
              </div>
            </div>
          )}

          {embedUrl ? (
            <div className="aspect-video w-full rounded-xl overflow-hidden bg-black border border-[var(--lakshya-border)]">
              <iframe
                src={embedUrl}
                title={`Solution video for ${questionNumber}`}
                className="w-full h-full"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-[var(--lakshya-surface-muted)] space-y-2 text-sm">
              <div className="flex items-center gap-2 font-medium">
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>Extracted QR Destination</span>
              </div>
              <div className="font-mono text-xs break-all text-[var(--lakshya-text-muted)] p-2.5 rounded-lg bg-[var(--lakshya-bg)] border border-[var(--lakshya-border)]">
                {qrLink.url}
              </div>
              <p className="text-xs text-[var(--lakshya-text-muted)]">
                This publisher link is not embeddable inline. Open the authorized source directly in a new browser tab.
              </p>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 pt-1">
            <div className="text-xs text-[var(--lakshya-text-muted)] truncate">
              {qrLink.label || 'QR Code Solution Link'} {qrLink.pageNumber ? `· Page ${qrLink.pageNumber}` : ''}
            </div>
            {isSafeHttp && (
              <div className="flex items-center gap-2 shrink-0">
                {!qrLink.isSafe && !confirmedExternal ? (
                  <button
                    onClick={() => setConfirmedExternal(true)}
                    className="px-3.5 py-2 text-xs font-medium rounded-lg border border-amber-500/40 text-amber-600 dark:text-amber-300 hover:bg-amber-500/10 whitespace-nowrap"
                  >
                    Allow External Open
                  </button>
                ) : (
                  <a
                    href={qrLink.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2 text-xs font-semibold rounded-lg bg-[var(--lakshya-accent)] text-white hover:bg-[var(--lakshya-accent-hover)] flex items-center gap-1.5 whitespace-nowrap"
                  >
                    Open Original Source
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
