import React, { useEffect } from 'react';
import { X, ExternalLink, Download, FileText } from 'lucide-react';
import { isPdfDocument } from '../../../utils/storagePreview';

interface DocumentPreviewModalProps {
  isOpen: boolean;
  url: string | null;
  title: string;
  subtitle?: string;
  onClose: () => void;
}

/**
 * In-page modal for previewing invoices, payment receipts, and gov fee slips
 * without browser popup blockers or broken new-tab redirects.
 */
export const DocumentPreviewModal: React.FC<DocumentPreviewModalProps> = ({
  isOpen,
  url,
  title,
  subtitle,
  onClose,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen || !url) return null;

  const isPdf = isPdfDocument(url);

  const handleOpenTab = () => {
    if (url.startsWith('blob:')) {
      // Opening raw blob: URLs directly fails in some browsers; wrap in an HTML PDF viewer tab
      const win = window.open('', '_blank');
      if (win) {
        win.document.write(
          `<!DOCTYPE html><html><head><title>${title}</title><style>html,body{margin:0;height:100%;background:#111}iframe{border:0;width:100%;height:100%}</style></head><body><iframe src="${url}"></iframe></body></html>`
        );
        win.document.close();
      }
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div
      className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-card border border-border rounded-3xl w-full max-w-4xl h-[85vh] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-border bg-muted/20 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
              <FileText size={18} />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-foreground truncate">{title}</h3>
              {subtitle && <p className="text-[11px] text-muted-foreground truncate">{subtitle}</p>}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleOpenTab}
              className="px-3 py-1.5 rounded-xl bg-muted hover:bg-muted/80 border border-border text-xs font-bold text-foreground flex items-center gap-1.5 cursor-pointer"
            >
              <ExternalLink size={13} /> Open Tab
            </button>
            <a
              href={url}
              download={`${title.replace(/[^a-z0-9_-]/gi, '_')}${isPdf ? '.pdf' : ''}`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-xl bg-primary/15 hover:bg-primary/25 text-primary text-xs font-bold flex items-center gap-1.5"
            >
              <Download size={13} /> Download
            </a>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
              aria-label="Close preview"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="flex-1 bg-black/40 flex items-center justify-center overflow-auto p-3">
          {isPdf ? (
            <iframe
              src={url}
              title={title}
              className="w-full h-full rounded-xl bg-white border border-border/50"
            />
          ) : (
            <img
              src={url}
              alt={title}
              className="max-w-full max-h-full object-contain rounded-xl shadow-lg"
            />
          )}
        </div>
      </div>
    </div>
  );
};
