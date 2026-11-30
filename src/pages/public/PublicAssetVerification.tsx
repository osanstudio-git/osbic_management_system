import React, { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { 
  ShieldCheck, AlertTriangle, Building2, Phone, Mail, 
  MapPin, CheckCircle2, Laptop, Monitor, Smartphone, 
  Cpu, Wrench, Package, Calendar, User, Copy, Check, 
  ArrowRight, ExternalLink, HelpCircle, ShieldAlert
} from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { usePublicAssetByTag } from '../../hooks/employee/useAssets';

export default function PublicAssetVerification() {
  const { tag } = useParams<{ tag: string }>();
  const { data: asset, isLoading, error } = usePublicAssetByTag(tag);
  const [copied, setCopied] = useState(false);

  const handleCopyTag = () => {
    if (!asset?.asset_tag) return;
    navigator.clipboard.writeText(asset.asset_tag);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const getCategoryIcon = (category?: string) => {
    switch (category) {
      case 'laptop': return <Laptop size={22} className="text-primary" />;
      case 'desktop_pc': return <Cpu size={22} className="text-primary" />;
      case 'monitor': return <Monitor size={22} className="text-primary" />;
      case 'sim_mobile': return <Smartphone size={22} className="text-primary" />;
      case 'peripheral': return <Package size={22} className="text-primary" />;
      default: return <Package size={22} className="text-primary" />;
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col justify-between p-4 sm:p-6 lg:p-8 font-sans selection:bg-primary/20">
      {/* Top Header */}
      <header className="max-w-xl mx-auto w-full flex items-center justify-between pb-6 border-b border-border/60">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-primary/10 border border-primary/25 flex items-center justify-center font-black text-primary font-syne text-lg shadow-sm">
            O
          </div>
          <div>
            <h1 className="font-syne font-black text-lg tracking-wider text-foreground">
              OSBIC INTERNATIONAL
            </h1>
            <p className="text-[10px] uppercase font-bold tracking-widest text-muted-foreground">
              Corporate Hardware &amp; Asset Registry
            </p>
          </div>
        </div>

        <span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center gap-1.5 shadow-sm">
          <ShieldCheck size={13} /> Official
        </span>
      </header>

      {/* Main Content */}
      <main className="max-w-xl mx-auto w-full my-6 flex-1 flex flex-col justify-center">
        {isLoading ? (
          <div className="p-10 rounded-3xl bg-card border border-border text-center space-y-4 shadow-xl">
            <div className="w-12 h-12 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary mx-auto animate-spin">
              <ShieldCheck size={24} />
            </div>
            <p className="text-sm font-bold text-foreground">Verifying Corporate Asset Tag...</p>
            <p className="text-xs text-muted-foreground font-mono">Checking official registry for {tag}</p>
          </div>
        ) : !asset || error ? (
          <motion.div 
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="p-8 rounded-3xl bg-card border border-border shadow-2xl text-center space-y-5"
          >
            <div className="w-16 h-16 rounded-3xl bg-rose-500/10 border border-rose-500/25 flex items-center justify-center text-rose-400 mx-auto">
              <ShieldAlert size={32} />
            </div>
            <div>
              <h2 className="text-xl font-syne font-bold text-foreground">Asset Tag Not Found</h2>
              <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
                No active corporate asset was found with the tag <strong className="text-foreground font-mono font-bold">{tag || 'UNKNOWN'}</strong> in the OSBIC International database.
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-muted/20 border border-border/80 text-left text-xs space-y-2">
              <p className="font-bold text-foreground flex items-center gap-1.5">
                <HelpCircle size={14} className="text-primary" /> Suspected Company Property?
              </p>
              <p className="text-muted-foreground text-[11px] leading-relaxed">
                If you have found hardware bearing an OSBIC label, please contact OSBIC Administration directly so our IT department can verify its serial number.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-2">
              <a
                href="tel:+96896240443"
                className="flex-1 py-3 px-4 rounded-xl bg-primary text-primary-foreground font-bold text-xs flex items-center justify-center gap-2 shadow-md hover:bg-primary/90 transition-all"
              >
                <Phone size={14} /> Call OSBIC HQ (+968 9624 0443)
              </a>
              <a
                href={`https://api.whatsapp.com/send?phone=96896240443&text=${encodeURIComponent(`Hello OSBIC, I scanned asset tag ${tag || ''} and need verification.`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="py-3 px-4 rounded-xl border border-border hover:bg-muted font-bold text-xs flex items-center justify-center gap-2 transition-all text-foreground"
              >
                WhatsApp Desk
              </a>
            </div>
          </motion.div>
        ) : (
          <motion.div 
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="p-6 sm:p-8 rounded-3xl bg-card border border-border shadow-2xl space-y-6"
          >
            {/* Status Ribbon & Asset Header */}
            <div className="flex items-start justify-between gap-4 pb-5 border-b border-border">
              <div className="flex items-center gap-3.5">
                <div className="w-14 h-14 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0 shadow-sm">
                  {getCategoryIcon(asset.category)}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-muted/60 text-muted-foreground border border-border/60">
                      {asset.category.replace('_', ' ')}
                    </span>
                    <button
                      onClick={handleCopyTag}
                      className="text-[10px] font-mono text-primary hover:text-primary/80 flex items-center gap-1 transition-colors"
                      title="Copy Tag"
                    >
                      {copied ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                      <span>{copied ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <h2 className="text-2xl font-mono font-black text-foreground tracking-wider mt-1">
                    {asset.asset_tag}
                  </h2>
                  <p className="text-sm font-bold text-foreground/90 mt-0.5">
                    {asset.name}
                  </p>
                </div>
              </div>

              {/* Status Pill */}
              <div className="text-right shrink-0">
                <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider border shadow-sm ${
                  asset.status === 'assigned'
                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                    : asset.status === 'in_stock'
                    ? 'bg-blue-500/10 text-blue-400 border-blue-500/30'
                    : asset.status === 'in_repair'
                    ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                    : 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                }`}>
                  <span className="w-2 h-2 rounded-full bg-current animate-pulse" />
                  {asset.status === 'assigned' ? 'Assigned' : asset.status.replace('_', ' ')}
                </span>
                <p className="text-[10px] text-muted-foreground mt-1">
                  {asset.branch?.name || 'OSBIC Ghala HQ'}
                </p>
              </div>
            </div>

            {/* Hardware Information Grid */}
            <div className="grid grid-cols-2 gap-3 p-4 rounded-2xl bg-muted/20 border border-border/80 text-xs">
              <div>
                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block">Equipment Model</span>
                <p className="font-bold text-foreground mt-0.5">{asset.model || asset.name || 'Standard Hardware'}</p>
              </div>
              <div>
                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block">Serial Number</span>
                <p className="font-mono text-foreground mt-0.5">{asset.serial_number || 'N/A'}</p>
              </div>
              <div>
                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block">Brand / Manufacturer</span>
                <p className="font-bold text-foreground mt-0.5">{asset.brand || 'Enterprise Grade'}</p>
              </div>
              <div>
                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block">Hardware Condition</span>
                <p className="font-bold text-emerald-400 capitalize mt-0.5">{asset.condition.replace('_', ' ')}</p>
              </div>
            </div>

            {/* Custody Assignment Details */}
            {asset.current_assignment ? (
              <div className="p-4 rounded-2xl bg-emerald-500/5 border border-emerald-500/20 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-emerald-400">
                  <span className="flex items-center gap-1.5 uppercase tracking-wider text-[10px]">
                    <User size={13} /> Active Custody Holder
                  </span>
                  <span className="font-mono text-[10px]">
                    Handover: {format(parseISO(asset.current_assignment.assigned_at), 'dd MMM yyyy')}
                  </span>
                </div>
                <div className="flex items-center justify-between pt-1">
                  <div>
                    <h4 className="font-bold text-foreground text-sm">
                      {asset.current_assignment.employee?.full_name || 'Assigned Staff Member'}
                    </h4>
                    <p className="text-[11px] text-muted-foreground font-mono">
                      {asset.current_assignment.employee?.employee_code || 'EMP'} • {asset.current_assignment.employee?.department?.toUpperCase() || 'Operations'} Department
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                    Handover Verified ✓
                  </span>
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-2xl bg-blue-500/5 border border-blue-500/20 text-xs text-blue-300">
                <div className="flex items-center gap-2 font-bold mb-1">
                  <CheckCircle2 size={15} /> Available in Corporate Inventory
                </div>
                <p className="text-[11px] text-muted-foreground">
                  This equipment is currently stored in the OSBIC IT / Administration stock room and ready for staff handover.
                </p>
              </div>
            )}

            {/* Property Warning Box */}
            <div className="p-3.5 rounded-xl bg-muted/30 border border-border/80 text-[11px] text-muted-foreground space-y-1">
              <p className="font-bold text-foreground flex items-center gap-1.5">
                <Building2 size={13} className="text-primary" /> Property of OSBIC International LLC
              </p>
              <p className="leading-relaxed">
                This item is corporate property. Unauthorized possession, disposal, or alteration of company assets is strictly prohibited under Sultanate of Oman commercial regulations.
              </p>
            </div>

            {/* "If Found" Contact Section */}
            <div className="space-y-2.5 pt-2 border-t border-border">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">
                Found or Misplaced Hardware? Please Contact:
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <a
                  href="tel:+96896240443"
                  className="p-3 rounded-xl bg-muted/40 hover:bg-muted border border-border flex items-center gap-2.5 transition-colors group"
                >
                  <Phone size={15} className="text-primary group-hover:scale-110 transition-transform" />
                  <div>
                    <span className="text-[9px] text-muted-foreground uppercase font-bold block">Hotline</span>
                    <span className="font-bold text-foreground">+968 9624 0443</span>
                  </div>
                </a>

                <a
                  href={`https://api.whatsapp.com/send?phone=96896240443&text=${encodeURIComponent(`Hello OSBIC, I found equipment with asset tag ${asset.asset_tag} (${asset.name}).`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-3 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/25 flex items-center gap-2.5 transition-colors group text-emerald-400"
                >
                  <Phone size={15} className="group-hover:scale-110 transition-transform" />
                  <div>
                    <span className="text-[9px] text-emerald-500/80 uppercase font-bold block">WhatsApp Support</span>
                    <span className="font-bold">+968 9624 0443</span>
                  </div>
                </a>
              </div>
            </div>

            {/* Employee Login Action */}
            <div className="text-center pt-2">
              <Link
                to={`/employee/assets?lookup=${asset.asset_tag}`}
                className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline font-bold"
              >
                <span>OSBIC Staff? Sign in to Manage Asset Custody</span>
                <ArrowRight size={13} />
              </Link>
            </div>
          </motion.div>
        )}
      </main>

      {/* Footer */}
      <footer className="max-w-xl mx-auto w-full text-center pt-4 border-t border-border/40 text-[10px] text-muted-foreground space-y-1">
        <p>© {new Date().getFullYear()} OSBIC International LLC • Corporate Services &amp; Management System</p>
        <p>Muscat, Sultanate of Oman • www.osbic.net</p>
      </footer>
    </div>
  );
}
