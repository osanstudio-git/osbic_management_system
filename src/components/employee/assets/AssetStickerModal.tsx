import React, { useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Printer, QrCode, ExternalLink, ShieldCheck } from 'lucide-react';
import { useReactToPrint } from 'react-to-print';
import { type Asset } from '../../../hooks/employee/useAssets';

interface AssetStickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  asset: Asset | null;
}

export const AssetStickerModal: React.FC<AssetStickerModalProps> = ({
  isOpen,
  onClose,
  asset
}) => {
  const printRef = useRef<HTMLDivElement>(null);

  const handlePrint = useReactToPrint({
    contentRef: printRef,
    documentTitle: asset ? `Asset_Sticker_${asset.asset_tag}` : 'Asset_Sticker',
    pageStyle: `
      @page {
        size: auto;
        margin: 4mm !important;
      }
      @media print {
        html, body {
          margin: 0 !important;
          padding: 0 !important;
          background: white !important;
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
        }
      }
    `
  });

  if (!isOpen || !asset) return null;

  // Public QR Code URL pointing to unauthenticated corporate hardware verification card
  const publicVerifyUrl = `${window.location.origin}/verify-asset/${asset.asset_tag}`;
  const qrCodeUrl = `https://api.qrserver.com/v1/create-qr-code/?size=300x300&margin=2&data=${encodeURIComponent(publicVerifyUrl)}`;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-md overflow-y-auto">
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.95 }}
          className="w-full max-w-sm bg-card border border-border rounded-3xl shadow-2xl overflow-hidden my-auto flex flex-col"
        >
          {/* Header */}
          <div className="p-4 border-b border-border flex items-center justify-between bg-muted/20">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-primary/10 border border-primary/25 flex items-center justify-center text-primary font-bold">
                <QrCode size={16} />
              </div>
              <div>
                <h3 className="font-syne font-bold text-foreground text-sm">Print Asset Label</h3>
                <p className="text-[10px] text-muted-foreground">Compact Hardware QR Sticker</p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="w-7 h-7 rounded-full hover:bg-muted flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
            >
              <X size={16} />
            </button>
          </div>

          <div className="p-5 space-y-4">
            {/* The Compact Printable Sticker (Centered QR on top, bold Tag below) */}
            <div 
              ref={printRef}
              className="bg-white text-black p-4 rounded-2xl border-2 border-dashed border-gray-300 shadow-sm flex flex-col items-center text-center font-sans select-none max-w-[210px] mx-auto print:w-[50mm] print:p-2 print:m-0 print:border-none print:shadow-none print:rounded-none"
            >
              {/* Top: OSBIC Branding */}
              <div className="flex items-center gap-1.5 mb-1.5">
                <div className="w-4 h-4 rounded bg-black text-white text-[8px] font-black flex items-center justify-center">
                  O
                </div>
                <div className="text-left">
                  <span className="text-[9px] font-black tracking-widest uppercase text-black block leading-tight">
                    OSBIC OMAN
                  </span>
                  <span className="text-[6.5px] font-bold uppercase tracking-wider text-gray-500 block">
                    Property of OSBIC
                  </span>
                </div>
              </div>

              {/* Center: Large High-Contrast QR Code */}
              <div className="p-1.5 bg-white border border-gray-300 rounded-xl my-1 inline-block">
                <img 
                  src={qrCodeUrl} 
                  alt={asset.asset_tag}
                  className="w-32 h-32 object-contain block"
                />
              </div>

              {/* Bottom: Bold Asset Tag & Device Details */}
              <div className="mt-1 space-y-0.5 w-full">
                <h2 className="text-lg font-mono font-black text-black tracking-widest leading-none">
                  {asset.asset_tag}
                </h2>
                <p className="text-[10px] font-bold text-gray-900 truncate">
                  {asset.model || asset.name}
                </p>
                <div className="text-[7.5px] text-gray-600 font-mono space-y-0.5 pt-0.5">
                  {asset.serial_number && (
                    <p className="truncate">S/N: {asset.serial_number}</p>
                  )}
                  <p>{asset.branch?.name || 'Muscat HQ'} • {asset.category.replace('_', ' ').toUpperCase()}</p>
                </div>
              </div>
            </div>

            {/* Helper Notes & Direct Preview Link */}
            <div className="text-center space-y-2">
              <p className="text-[10px] text-muted-foreground">
                Affix to hardware chassis or laptop underside. Camera scan instantly opens official public verification card.
              </p>
              <a
                href={publicVerifyUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] text-primary hover:underline font-bold"
              >
                <span>Test Scan URL in Browser</span>
                <ExternalLink size={11} />
              </a>
            </div>

            {/* Actions */}
            <div className="pt-2 border-t border-border flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl border border-border text-xs font-bold text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-all"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => handlePrint()}
                className="px-4 py-2 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-bold transition-all shadow-md shadow-primary/20 flex items-center gap-1.5"
              >
                <Printer size={14} /> Print Sticker
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
