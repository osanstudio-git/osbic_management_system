import React, { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { 
  ShieldCheck, Building2, Phone, Mail, 
  MapPin, CheckCircle2, Laptop, Monitor, Smartphone, 
  Cpu, Package, Calendar, User, Copy, Check, 
  ArrowRight, ExternalLink, HelpCircle, ShieldAlert,
  MessageCircle, Sparkles, Hash, Tag, Info
} from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { usePublicAssetByTag } from '../../hooks/employee/useAssets';

export default function PublicAssetVerification() {
  const { tag } = useParams<{ tag: string }>();
  const { data: asset, isLoading, error } = usePublicAssetByTag(tag);
  const [copiedTag, setCopiedTag] = useState(false);
  const [copiedSerial, setCopiedSerial] = useState(false);

  const handleCopyTag = () => {
    if (!asset?.asset_tag) return;
    navigator.clipboard.writeText(asset.asset_tag);
    setCopiedTag(true);
    setTimeout(() => setCopiedTag(false), 2000);
  };

  const handleCopySerial = () => {
    if (!asset?.serial_number) return;
    navigator.clipboard.writeText(asset.serial_number);
    setCopiedSerial(true);
    setTimeout(() => setCopiedSerial(false), 2000);
  };

  const getCategoryIcon = (category?: string) => {
    switch (category) {
      case 'laptop': return <Laptop className="w-6 h-6 text-primary" />;
      case 'desktop_pc': return <Cpu className="w-6 h-6 text-primary" />;
      case 'monitor': return <Monitor className="w-6 h-6 text-primary" />;
      case 'sim_mobile': return <Smartphone className="w-6 h-6 text-primary" />;
      default: return <Package className="w-6 h-6 text-primary" />;
    }
  };

  const whatsappMessage = encodeURIComponent(
    `Hello OSBIC Management, I scanned the corporate asset QR sticker for tag ${asset?.asset_tag || tag || ''} (${asset?.name || 'Device'}).`
  );

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between font-sans selection:bg-amber-500/20 antialiased">
      {/* ─── Mobile Sticky Top Bar ─── */}
      <header className="sticky top-0 z-30 bg-slate-950/80 backdrop-blur-xl border-b border-slate-800/80 px-4 py-3">
        <div className="max-w-md mx-auto flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center font-black text-slate-950 font-syne text-sm shadow-md shadow-amber-500/20">
              O
            </div>
            <div>
              <span className="font-syne font-black text-xs tracking-wider text-white block leading-tight">
                OSBIC INTERNATIONAL
              </span>
              <span className="text-[9px] uppercase font-bold tracking-widest text-slate-400 block">
                Asset Registry • سجل العهد
              </span>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 shadow-sm">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            Verified • معتمد
          </span>
        </div>
      </header>

      {/* ─── Main Content Container ─── */}
      <main className="max-w-md mx-auto w-full px-3.5 py-4 flex-1 flex flex-col justify-center">
        {isLoading ? (
          /* Loading State */
          <div className="p-8 rounded-3xl bg-slate-900/90 border border-slate-800 text-center space-y-4 shadow-2xl my-auto">
            <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-center text-amber-400 mx-auto animate-pulse">
              <ShieldCheck className="w-7 h-7" />
            </div>
            <div>
              <p className="text-sm font-bold text-white">Verifying Asset Tag...</p>
              <p className="text-xs text-slate-400 font-mono mt-1">Checking registry for {tag}</p>
            </div>
          </div>
        ) : !asset || error ? (
          /* Not Found State */
          <motion.div 
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            className="p-6 rounded-3xl bg-slate-900 border border-slate-800 shadow-2xl text-center space-y-4 my-auto"
          >
            <div className="w-14 h-14 rounded-2xl bg-rose-500/10 border border-rose-500/25 flex items-center justify-center text-rose-400 mx-auto">
              <ShieldAlert className="w-7 h-7" />
            </div>
            <div>
              <h2 className="text-lg font-syne font-bold text-white">Asset Not Registered</h2>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Tag <strong className="text-amber-400 font-mono font-bold">{tag || 'UNKNOWN'}</strong> was not found in the official OSBIC hardware registry.
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-950/60 border border-slate-800/80 text-left text-xs space-y-1.5">
              <p className="font-bold text-slate-200 flex items-center gap-1.5 text-[11px]">
                <HelpCircle size={13} className="text-amber-400" /> Suspected OSBIC Property?
              </p>
              <p className="text-slate-400 text-[10.5px] leading-relaxed">
                If you have found equipment with this sticker, please call OSBIC Operations to verify the serial number.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <a
                href="tel:+96896240443"
                className="py-3 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 shadow-md transition-all active:scale-98"
              >
                <Phone size={14} /> Call OSBIC
              </a>
              <a
                href={`https://api.whatsapp.com/send?phone=96896240443&text=${encodeURIComponent(`Hello OSBIC, I found an item with unverified tag ${tag || ''}.`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="py-3 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-md transition-all active:scale-98"
              >
                <MessageCircle size={14} /> WhatsApp
              </a>
            </div>
          </motion.div>
        ) : (
          /* ─── Verified Asset Card (Mobile Optimized) ─── */
          <motion.div 
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
            className="space-y-3.5"
          >
            {/* 1. Hero Identity Card */}
            <div className="p-5 rounded-3xl bg-gradient-to-b from-slate-900 via-slate-900 to-slate-950 border border-slate-800 shadow-xl relative overflow-hidden">
              {/* Subtle Ambient Background Glow */}
              <div className="absolute top-0 right-0 w-32 h-32 bg-amber-500/5 rounded-full blur-2xl pointer-events-none" />

              <div className="flex items-start justify-between gap-3 relative z-10">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center shrink-0 shadow-inner">
                    {getCategoryIcon(asset.category)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[9px] uppercase tracking-wider font-bold px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
                        {asset.category.replace('_', ' ')}
                      </span>
                      <button
                        onClick={handleCopyTag}
                        className="text-[9.5px] font-mono text-amber-400 hover:text-amber-300 flex items-center gap-0.5 transition-colors active:scale-95 px-1 py-0.5"
                      >
                        {copiedTag ? <Check size={11} className="text-emerald-400" /> : <Copy size={11} />}
                        <span>{copiedTag ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>

                    <h2 className="text-xl sm:text-2xl font-mono font-black text-white tracking-wider mt-1 truncate">
                      {asset.asset_tag}
                    </h2>
                  </div>
                </div>

                {/* Status Badge */}
                <div className="text-right shrink-0">
                  <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border shadow-sm ${
                    asset.status === 'assigned'
                      ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                      : asset.status === 'in_stock'
                      ? 'bg-blue-500/15 text-blue-400 border-blue-500/30'
                      : asset.status === 'in_repair'
                      ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                      : 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                  }`}>
                    <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse" />
                    {asset.status === 'assigned' ? 'Assigned' : asset.status.replace('_', ' ')}
                  </span>
                  <p className="text-[9.5px] text-slate-400 mt-1 truncate max-w-[110px]">
                    {asset.branch?.name || 'OSBIC Ghala HQ'}
                  </p>
                </div>
              </div>

              {/* Title & Brand Banner */}
              <div className="mt-4 pt-3.5 border-t border-slate-800/80">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                  Device Description
                </span>
                <p className="text-sm font-bold text-white mt-0.5">
                  {asset.name}
                </p>
              </div>
            </div>

            {/* 2. Custody Assignment Card */}
            {asset.current_assignment ? (
              <div className="p-4 rounded-2xl bg-emerald-950/20 border border-emerald-500/30 shadow-md space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                    <User size={13} /> Active Custody Holder • حامل العهدة
                  </span>
                  <span className="text-[9.5px] font-mono text-emerald-400/80">
                    Handover: {format(parseISO(asset.current_assignment.assigned_at), 'dd MMM yyyy')}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3 pt-0.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center font-bold text-emerald-400 font-syne text-xs shrink-0">
                      {asset.current_assignment.employee?.full_name?.slice(0, 2).toUpperCase() || 'EM'}
                    </div>
                    <div className="min-w-0">
                      <h4 className="font-bold text-white text-xs sm:text-sm truncate">
                        {asset.current_assignment.employee?.full_name || 'Assigned Staff Member'}
                      </h4>
                      <p className="text-[10px] text-slate-400 font-mono truncate">
                        {asset.current_assignment.employee?.employee_code || 'EMP'} • {asset.current_assignment.employee?.department?.toUpperCase() || 'Staff'}
                      </p>
                    </div>
                  </div>

                  <span className="px-2 py-0.5 rounded text-[9px] font-mono font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 shrink-0">
                    Verified ✓
                  </span>
                </div>
              </div>
            ) : (
              <div className="p-3.5 rounded-2xl bg-blue-950/20 border border-blue-500/30 text-xs text-blue-300 flex items-center gap-2.5">
                <CheckCircle2 size={16} className="text-blue-400 shrink-0" />
                <div className="min-w-0">
                  <p className="font-bold text-white text-xs">Corporate Stock Inventory</p>
                  <p className="text-[10.5px] text-slate-400">Stored at OSBIC IT/HR Stock Room ready for assignment.</p>
                </div>
              </div>
            )}

            {/* 3. Hardware Specs Grid (2 Columns, Mobile-First) */}
            <div className="grid grid-cols-2 gap-2 p-3 rounded-2xl bg-slate-900 border border-slate-800 text-xs">
              <div className="p-2 rounded-xl bg-slate-950/50 border border-slate-800/60">
                <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">Model</span>
                <p className="font-bold text-white text-xs mt-0.5 truncate">{asset.model || asset.name || 'Standard'}</p>
              </div>

              <div className="p-2 rounded-xl bg-slate-950/50 border border-slate-800/60">
                <div className="flex items-center justify-between">
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">Serial No.</span>
                  {asset.serial_number && (
                    <button onClick={handleCopySerial} className="text-slate-400 hover:text-white" title="Copy S/N">
                      {copiedSerial ? <Check size={10} className="text-emerald-400" /> : <Copy size={10} />}
                    </button>
                  )}
                </div>
                <p className="font-mono text-white text-xs mt-0.5 truncate">{asset.serial_number || 'N/A'}</p>
              </div>

              <div className="p-2 rounded-xl bg-slate-950/50 border border-slate-800/60">
                <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">Manufacturer</span>
                <p className="font-bold text-white text-xs mt-0.5 truncate">{asset.brand || 'Enterprise'}</p>
              </div>

              <div className="p-2 rounded-xl bg-slate-950/50 border border-slate-800/60">
                <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">Condition</span>
                <p className="font-bold text-emerald-400 capitalize text-xs mt-0.5 truncate">{asset.condition.replace('_', ' ')}</p>
              </div>
            </div>

            {/* 4. Legal / Ownership Notice */}
            <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 text-[10.5px] text-slate-400 space-y-1">
              <p className="font-bold text-slate-200 flex items-center gap-1.5 text-[11px]">
                <Building2 size={13} className="text-amber-400" /> Property of OSBIC International LLC
              </p>
              <p className="leading-relaxed text-[10px]">
                This hardware is official company property. Unauthorized retention, alteration, or transfer is prohibited under Oman Commercial Law.
              </p>
            </div>

            {/* 5. Mobile Action Buttons (Thumb-Friendly 48px Height) */}
            <div className="space-y-2 pt-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block text-center">
                Found or Need Verification? اتصل بنا
              </span>
              <div className="grid grid-cols-2 gap-2">
                <a
                  href="tel:+96896240443"
                  className="h-12 rounded-xl bg-slate-900 hover:bg-slate-850 active:bg-slate-800 border border-slate-700/80 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition-all active:scale-98"
                >
                  <Phone size={15} className="text-amber-400" />
                  <span>Call HQ Desk</span>
                </a>

                <a
                  href={`https://api.whatsapp.com/send?phone=96896240443&text=${whatsappMessage}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-12 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-md shadow-emerald-950/40 transition-all active:scale-98"
                >
                  <MessageCircle size={16} />
                  <span>WhatsApp Desk</span>
                </a>
              </div>
            </div>

            {/* 6. Staff Gateway Link */}
            <div className="text-center pt-2">
              <Link
                to={`/employee/assets?lookup=${asset.asset_tag}`}
                className="inline-flex items-center gap-1.5 text-xs text-amber-400 hover:text-amber-300 font-bold active:scale-98 transition-all p-1"
              >
                <span>OSBIC Staff? Sign in to Manage Asset</span>
                <ArrowRight size={13} />
              </Link>
            </div>
          </motion.div>
        )}
      </main>

      {/* ─── Mobile Safe Footer ─── */}
      <footer className="max-w-md mx-auto w-full text-center py-4 px-4 border-t border-slate-800/80 text-[10px] text-slate-500 space-y-0.5">
        <p className="font-medium text-slate-400">OSBIC International LLC • Corporate Assets System</p>
        <p>Muscat, Sultanate of Oman • <a href="https://osbic.net" target="_blank" rel="noreferrer" className="underline hover:text-slate-300">www.osbic.net</a></p>
      </footer>
    </div>
  );
}
