import React, { useState } from 'react';
import { Outlet, NavLink, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ErrorBoundary } from '../components/shared/ErrorBoundary';
import { 
  Users, 
  ClipboardList, 
  Bell, 
  HelpCircle,
  LogOut,
  ChevronLeft,
  ChevronRight,
   Search,
   Globe,
   User,
   MessageSquare,
   PieChart,
   LayoutDashboard,
   FileText,
   Shield,
   Zap,
   Menu,
   X,
   MapPin,
   ChevronDown,
   Building2,
   ShieldCheck,
   Megaphone,
   Handshake,
   ShoppingBag,
   BarChart3,
   Briefcase,
   Compass,
   Sparkles,
   Landmark,
   DollarSign,
   Calendar,
   Wallet,
   FileSpreadsheet,
   Crown,
   Plane,
   BookOpen,
   TrendingUp,
   Clock,
   UserCheck,
   Barcode,
   Link2,
   Phone,
   Activity
 } from 'lucide-react';
import ThemeToggle from '../components/ThemeToggle';
import { TopBarNotifications } from '../components/employee/TopBarNotifications';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from 'react-i18next';
import { GlobalNotificationListener } from '../components/shared/GlobalNotificationListener';
import { AssignmentBanner } from '../components/employee/AssignmentBanner';
import { QuickUpdateWidget } from '../components/employee/QuickUpdateWidget';
import { useRealtime } from '../hooks/useRealtime';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { supabase } from '../lib/supabase';
import toast from 'react-hot-toast';
import { useBranch } from '../contexts/BranchContext';
import { BirthdayCelebrationModal } from '../components/employee/BirthdayCelebrationModal';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

interface NavSingleItem {
  type?: 'item';
  key: string;
  label: string;
  icon: any;
  path: string;
}

interface NavGroupItem {
  type: 'group';
  key: string;
  label: string;
  icon: any;
  basePaths: string[];
  children: {
    key: string;
    label: string;
    icon: any;
    path: string;
  }[];
}

type NavigationEntry = NavSingleItem | NavGroupItem;

const NavGroupSection: React.FC<{
  entry: NavGroupItem;
  collapsed: boolean;
  setCollapsed: (v: boolean) => void;
  location: ReturnType<typeof useLocation>;
  onMobileClose: () => void;
}> = ({ entry, collapsed, setCollapsed, location, onMobileClose }) => {
  const isGroupActive = entry.basePaths.some(p => location.pathname === p || location.pathname.startsWith(p + '/'));
  const [isOpen, setIsOpen] = useState(isGroupActive);

  React.useEffect(() => {
    if (isGroupActive) {
      setIsOpen(true);
    }
  }, [isGroupActive]);

  const handleToggle = () => {
    if (collapsed) {
      setCollapsed(false);
      setIsOpen(true);
    } else {
      setIsOpen(prev => !prev);
    }
  };

  return (
    <div className="space-y-1">
      <button
        type="button"
        onClick={handleToggle}
        className={cn(
          "w-full flex items-center justify-between px-3 py-2.5 rounded-xl transition-all duration-200 text-sm font-semibold select-none group",
          isGroupActive
            ? "bg-primary/10 text-primary border border-primary/25 shadow-[0_0_12px_rgba(var(--primary),0.08)]"
            : "text-muted-foreground hover:bg-foreground/5 hover:text-foreground"
        )}
        title={collapsed ? entry.label : undefined}
      >
        <div className="flex items-center gap-3 min-w-0">
          <entry.icon size={19} className={cn("shrink-0 transition-colors", isGroupActive ? "text-primary" : "text-muted-foreground group-hover:text-foreground")} />
          {!collapsed && (
            <span className="truncate font-medium">{entry.label}</span>
          )}
        </div>
        {!collapsed && (
          <ChevronDown
            size={16}
            className={cn(
              "shrink-0 transition-transform duration-200 text-muted-foreground",
              isOpen ? "rotate-180 text-primary" : ""
            )}
          />
        )}
      </button>

      <AnimatePresence initial={false}>
        {isOpen && !collapsed && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden space-y-1 ltr:pl-3.5 rtl:pr-3.5 ltr:border-l rtl:border-r border-primary/25 ms-3 my-1"
          >
            {entry.children.map((child) => {
              let isChildActive = false;
              if (child.path.includes('?')) {
                const [targetPath, targetQuery] = child.path.split('?');
                const isPathMatch = location.pathname === targetPath;
                const currentParams = new URLSearchParams(location.search);
                const targetParams = new URLSearchParams(targetQuery);

                if (targetQuery.includes('view=expiries')) {
                  isChildActive = isPathMatch && currentParams.get('view') === 'expiries';
                } else if (targetQuery.includes('view=employees')) {
                  isChildActive = isPathMatch && (currentParams.get('view') === 'employees' || currentParams.get('view') !== 'expiries');
                } else if (targetPath === '/employee/marketing/channels') {
                  const targetView = targetParams.get('view');
                  const targetTab = targetParams.get('tab');
                  const curView = currentParams.get('view');
                  const curTab = currentParams.get('tab');
                  if (targetView === 'connections') {
                    isChildActive = isPathMatch && curView !== 'data' && !curTab;
                  } else if (targetView === 'data' && targetTab) {
                    isChildActive =
                      isPathMatch &&
                      (curTab === targetTab || (curView === 'data' && !curTab && targetTab === 'meta_forms'));
                  }
                } else {
                  isChildActive = isPathMatch && location.search.includes(targetQuery);
                }
              } else {
                isChildActive = location.pathname === child.path;
              }

              return (
                <NavLink
                  key={child.key}
                  to={child.path}
                  onClick={onMobileClose}
                  className={cn(
                    "flex items-center gap-2.5 px-2.5 py-2 rounded-lg transition-all duration-150 text-xs font-medium group",
                    isChildActive
                      ? "bg-primary/20 text-primary font-bold shadow-sm border border-primary/30"
                      : "text-muted-foreground hover:bg-foreground/5 hover:text-foreground"
                  )}
                >
                  <child.icon
                    size={15}
                    className={cn(
                      "shrink-0 transition-colors",
                      isChildActive ? "text-primary" : "text-muted-foreground/80 group-hover:text-foreground"
                    )}
                  />
                  <span className="truncate">{child.label}</span>
                  {isChildActive && (
                    <span className="ltr:ml-auto rtl:mr-auto w-1.5 h-1.5 rounded-full bg-primary animate-pulse shrink-0" />
                  )}
                </NavLink>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

const EmployeeLayout: React.FC = () => {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [branchDropdownOpen, setBranchDropdownOpen] = useState(false);
  const location = useLocation();
  const { profile, role, signOut } = useAuth();
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === 'rtl';
  const { branches, selectedBranchId, setSelectedBranchId, selectedBranch } = useBranch();
  const isManagerOrAdmin = profile?.is_manager || profile?.role === 'admin';

  useRealtime(profile?.id);

  // Close mobile menu on route change
  React.useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  const [availability, setAvailability] = useState(profile?.availability_status || 'on-work');

  React.useEffect(() => {
    if (profile) setAvailability(profile.availability_status || 'on-work');
  }, [profile]);

  const toggleAvailability = async () => {
    if (!profile?.id) return;
    const newStatus = availability === 'available' ? 'on-work' : 'available';
    setAvailability(newStatus);
    try {
      await supabase.from('profiles').update({ availability_status: newStatus }).eq('id', profile.id);
      toast.success(newStatus === 'available' ? (isRtl ? 'تم تحديد حالتك كمتاح لتلقي المهام' : 'You are now marked as Available for tasks') : (isRtl ? 'تم تحديد حالتك كقيد العمل' : 'You are now marked as On-Work'));
    } catch (err) {
      toast.error(isRtl ? 'فشل تحديث الحالة' : 'Failed to update status');
      setAvailability(availability);
    }
  };

  // Birthday Detection & Morning Celebration
  const [showBirthdayModal, setShowBirthdayModal] = useState(false);

  React.useEffect(() => {
    const rawDob = (profile as any)?.date_of_birth;
    if (!profile?.id || !rawDob) return;

    try {
      const today = new Date();
      const currentMonth = today.getMonth() + 1; // 1 - 12
      const currentDay = today.getDate(); // 1 - 31
      const currentYear = today.getFullYear();

      const parts = rawDob.split('-');
      if (parts.length >= 3) {
        const bMonth = parseInt(parts[1], 10);
        const bDay = parseInt(parts[2], 10);

        if (bMonth === currentMonth && bDay === currentDay) {
          const storageKey = `osbic_bday_seen_${profile.id}_${currentYear}`;
          if (!localStorage.getItem(storageKey)) {
            setShowBirthdayModal(true);
          }
        }
      }
    } catch (err) {
      console.warn('Could not parse birthday date:', err);
    }
  }, [profile]);

  const handleDismissBirthday = () => {
    setShowBirthdayModal(false);
    if (profile?.id) {
      const currentYear = new Date().getFullYear();
      localStorage.setItem(`osbic_bday_seen_${profile.id}_${currentYear}`, 'true');
    }
  };

  const isSalesHead = Boolean(
    (profile as any)?.is_sales_head === true ||
    (profile as any)?.is_sales_head === 'true' ||
    (profile as any)?.is_sales_head === 1 ||
    (profile as any)?.can_assign_leads === true ||
    profile?.is_manager ||
    profile?.role === 'admin' ||
    role === 'admin'
  );

  const isOpsHead = Boolean(
    (profile as any)?.is_ops_head === true ||
    (profile as any)?.is_ops_head === 'true' ||
    (profile as any)?.is_ops_head === 1 ||
    profile?.is_manager ||
    profile?.role === 'admin' ||
    role === 'admin'
  );

  const isHRAdmin = Boolean(
    profile?.department === 'hr' ||
    profile?.is_manager ||
    profile?.role === 'admin' ||
    role === 'admin'
  );

  const navItems: NavigationEntry[] = [
    { type: 'item', key: 'home', label: isRtl ? 'لوحة القيادة' : 'Dashboard', icon: LayoutDashboard, path: '/employee' },
    ...(profile?.can_do_sales ? [
      { type: 'item' as const, key: 'leads', label: isRtl ? 'العملاء المحتملين' : 'Leads & Sales', icon: Users, path: '/employee/leads' },
      { type: 'item' as const, key: 'daily_sales_sheet', label: isRtl ? 'ورقة المبيعات اليومية' : 'Daily Sales Sheet', icon: FileSpreadsheet, path: '/employee/leads?dailySheet=true' }
    ] : []),
    ...(isSalesHead ? [
      { type: 'item' as const, key: 'sales_team_reports', label: isRtl ? 'تقارير فريق المبيعات' : 'Sales Team Reports', icon: BarChart3, path: '/employee/sales-team-reports' }
    ] : []),
    ...(isOpsHead ? [
      { type: 'item' as const, key: 'ops_command', label: isRtl ? 'غرفة عمليات التوزيع' : 'Ops Command Center', icon: Compass, path: '/employee/ops-command' },
      { type: 'item' as const, key: 'ops_team_reports', label: isRtl ? 'مركز فريق العمليات' : 'Ops Team Hub', icon: Briefcase, path: '/employee/ops-team-reports' }
    ] : []),
    { type: 'item' as const, key: 'my_clients', label: isRtl ? 'عملاء الفرع' : 'My Clients', icon: Users, path: '/employee/clients' },
    { type: 'item' as const, key: 'my_tasks', label: isRtl ? 'الوظائف والمهام' : 'Active Jobs', icon: ClipboardList, path: '/employee/tasks' },
    // Open Task Pool Marketplace — open for ops employees to claim tasks
    ...(profile?.can_do_ops ? [{ type: 'item' as const, key: 'task_pool', label: isRtl ? 'سوق المهام المتاح' : 'Task Marketplace', icon: Sparkles, path: '/employee/task-pool' }] : []),
    // Ops queue — shown if employee can do ops work
    ...(profile?.can_do_ops && !profile?.is_manager ? [{ type: 'item' as const, key: 'ops_queue', label: isRtl ? 'مهامي' : 'My Tasks', icon: Zap, path: '/employee/my-tasks' }] : []),
    // Daily Sales — shown for ops employees, branch managers, and admins
    ...(profile?.can_do_ops || isManagerOrAdmin ? [{ type: 'item' as const, key: 'daily_sales', label: isRtl ? 'المبيعات اليومية' : 'Daily Sales', icon: ShoppingBag, path: '/employee/daily-sales' }] : []),
    // Invoices & Quotes
    { type: 'item' as const, key: 'invoices', label: isRtl ? 'الفواتير وعروض الأسعار' : 'Invoices & Quotes', icon: FileText, path: '/employee/invoices' },
    // PRO queue — shown for PRO agents
    ...(profile?.is_pro ? [{ type: 'item' as const, key: 'pro_queue', label: isRtl ? 'طابور المعقب' : 'PRO Queue', icon: Shield, path: '/employee/pro-queue' }] : []),
    { type: 'item' as const, key: 'reports', label: isRtl ? 'التقارير' : 'Reports', icon: PieChart, path: '/employee/reports' },
    ...(isManagerOrAdmin || profile?.department === 'migrate' || (profile as any)?.is_migrate_specialist ? [
      ...((profile as any)?.migrate_specialty === 'global_visa' ? [] : [
        { type: 'item' as const, key: 'golden_visa', label: isRtl ? 'التأشيرات الذهبية للمستثمرين' : 'Golden Visa Desk', icon: Crown, path: '/employee/golden-visa' }
      ]),
      ...((profile as any)?.migrate_specialty === 'golden_visa' ? [] : [
        { type: 'item' as const, key: 'global_visa', label: isRtl ? 'تأشيرات السفر العالمية' : 'Global Tourist Visas', icon: Plane, path: '/employee/global-visa' }
      ]),
      { type: 'item' as const, key: 'migrate_hub', label: isRtl ? 'الهجرة والتأشيرات الذهبية' : 'OSBIC Migrate Hub', icon: Globe, path: '/employee/migrate' }
    ] : []),
    { type: 'item' as const, key: 'messages', label: isRtl ? 'الرسائل' : 'Messages', icon: MessageSquare, path: '/employee/messages' },
    { type: 'item' as const, key: 'notifications', label: isRtl ? 'الإشعارات' : 'Notifications', icon: Bell, path: '/employee/notifications' },
    ...(profile?.can_do_marketing ? [
      { type: 'item' as const, key: 'marketing', label: isRtl ? 'مركز التسويق' : 'Marketing Hub', icon: Megaphone, path: '/employee/marketing' },
      {
        type: 'group' as const,
        key: 'channels_data_group',
        label: isRtl ? 'القنوات والبيانات' : 'Channels & Data',
        icon: Link2,
        basePaths: ['/employee/marketing/channels'],
        children: [
          { key: 'connected_channels', label: isRtl ? 'القنوات المتصلة' : 'Connected Channels', icon: Link2, path: '/employee/marketing/channels?view=connections' },
          { key: 'data_meta_forms', label: isRtl ? 'نماذج ميتا وإنستغرام' : 'Meta & IG Form Leads', icon: FileText, path: '/employee/marketing/channels?view=data&tab=meta_forms' },
          { key: 'data_ig_dms', label: isRtl ? 'رسائل إنستغرام' : 'Instagram DMs', icon: MessageSquare, path: '/employee/marketing/channels?view=data&tab=ig_dms' },
          { key: 'data_numbers', label: isRtl ? 'عملاء أرقام الحملات' : 'Campaign Number Leads', icon: Phone, path: '/employee/marketing/channels?view=data&tab=numbers' },
          { key: 'data_google_web', label: isRtl ? 'عملاء جوجل والموقع' : 'Google & Website Leads', icon: Globe, path: '/employee/marketing/channels?view=data&tab=google_website' },
          { key: 'data_ad_spend', label: isRtl ? 'إنفاق الإعلانات والتكلفة' : 'Ad Spend & Cost Per Lead', icon: BarChart3, path: '/employee/marketing/channels?view=data&tab=ad_spend' },
          { key: 'data_activity', label: isRtl ? 'سجل الاستقبال التلقائي' : 'Auto-Receive Activity', icon: Activity, path: '/employee/marketing/channels?view=data&tab=activity' },
        ],
      },
    ] : []),

    // 💼 Finance Selector Accordion (Accounts, Finance & Revenue, Sales Receipt Audit, Gov Outflows)
    ...(profile?.can_do_accounts || isHRAdmin ? [{
      type: 'group' as const,
      key: 'finance_group',
      label: isRtl ? 'المالية' : 'Finance',
      icon: Wallet,
      basePaths: ['/employee/accounts', '/employee/finance', '/employee/sales-audit', '/employee/gov-outflows', '/employee/migrate'],
      children: [
        { key: 'accounts', label: isRtl ? 'الحسابات والسجلات' : 'Accounts & Ledger', icon: FileText, path: '/employee/accounts' },
        { key: 'finance', label: isRtl ? 'المركز المالي والمبيعات' : 'Finance & Revenue', icon: TrendingUp, path: '/employee/finance' },
        { key: 'migrate_finance', label: isRtl ? 'مبيعات وإيرادات الهجرة' : 'OSBIC Migrate Sales', icon: Globe, path: '/employee/migrate' },
        { key: 'sales_audit', label: isRtl ? 'تدقيق سندات المبيعات' : 'Sales Receipt Audit', icon: DollarSign, path: '/employee/sales-audit' },
        { key: 'gov_outflows', label: isRtl ? 'المدفوعات الحكومية والموردين' : 'Gov & Supplier Outflows', icon: Landmark, path: '/employee/gov-outflows' },
      ]
    }] : []),

    // 🏢 HR Selector Accordion (Employee Details, Expiry Radar, Leaves & Attendance, Assets)
    ...(isHRAdmin ? [{
      type: 'group' as const,
      key: 'hr_group',
      label: isRtl ? 'الموارد البشرية' : 'HR',
      icon: Building2,
      basePaths: ['/employee/team-directory', '/employee/leaves-attendance', '/employee/hr', '/employee/assets'],
      children: [
        { key: 'hr_employees', label: isRtl ? 'تفاصيل الموظفين' : 'Employee Details', icon: Users, path: '/employee/team-directory?view=employees' },
        { key: 'hr_expiries', label: isRtl ? 'رادار الصلاحيات والوثائق' : 'Expiry Things & Radar', icon: Clock, path: '/employee/team-directory?view=expiries' },
        { key: 'hr_leaves', label: isRtl ? 'الإجازات وسجل الحضور' : 'Leaves & Attendance', icon: Calendar, path: '/employee/leaves-attendance' },
        { key: 'hr_assets', label: isRtl ? 'العهدة والأجهزة والمعدات' : 'Company Assets & Custody', icon: Barcode, path: '/employee/assets' },
      ]
    }] : []),

    ...(profile?.is_manager ? [
      { type: 'item' as const, key: 'team', label: isRtl ? 'فريق الفرع' : 'Branch Team', icon: Users, path: '/employee/team' },
      { type: 'item' as const, key: 'approvals', label: isRtl ? 'مركز الموافقات' : 'Approval Hub', icon: ShieldCheck, path: '/employee/approvals' },
      { type: 'item' as const, key: 'pipeline', label: isRtl ? 'مخطط العمليات' : 'Workflow Pipeline', icon: Globe, path: '/employee/pipeline' },
    ] : []),
    ...(profile?.is_saudi_rep || profile?.is_manager ? [
      { type: 'item' as const, key: 'b2b_saudi', label: isRtl ? 'إدارة B2B والسعودية' : 'Saudi & B2B Hub', icon: Handshake, path: '/employee/b2b-saudi' }
    ] : []),
    { type: 'item' as const, key: 'profile', label: isRtl ? 'الحساب والأمان' : 'Profile & Security', icon: User, path: '/employee/profile' },
  ].filter(item => {
    // Migrate-only staff: dedicated desk isolation (only their specialized desk(s), hub, messages, notifications, profile)
    if ((profile?.department === 'migrate' || (profile as any)?.is_migrate_specialist) && !profile?.is_manager && !profile?.can_do_ops && !profile?.can_do_sales && !profile?.can_do_marketing && !profile?.can_do_accounts && !profile?.is_pro) {
      return ['home', 'golden_visa', 'global_visa', 'migrate_hub', 'messages', 'notifications', 'profile'].includes(item.key);
    }
    // PRO agents: only home, pro queue, and profile
    if (profile?.is_pro) {
      return ['home', 'pro_queue', 'profile'].includes(item.key);
    }
    // HR-only staff: only Dashboard, Messages, Notifications, Finance Group, HR Group, Profile
    if (profile?.department === 'hr' && !profile?.is_manager && !profile?.can_do_ops && !profile?.can_do_sales && !profile?.can_do_marketing && !profile?.can_do_accounts && !profile?.is_pro) {
      return ['home', 'messages', 'notifications', 'finance_group', 'hr_group', 'profile'].includes(item.key);
    }
    // Accounts-only staff: only Dashboard, Finance Group, Invoices, Messages, Profile
    if (profile?.can_do_accounts && !profile?.is_manager && !profile?.can_do_ops && !profile?.can_do_sales && !profile?.can_do_marketing && !profile?.is_pro) {
      return ['home', 'finance_group', 'invoices', 'messages', 'profile'].includes(item.key);
    }
    // Marketing-only staff: only Dashboard, Marketing Hub, Channels & Data Group, Reports, Messages, Profile
    if (profile?.can_do_marketing && !profile?.is_manager && !profile?.can_do_ops && !profile?.can_do_sales && !profile?.can_do_accounts && !profile?.is_pro) {
      return ['home', 'marketing', 'channels_data_group', 'reports', 'messages', 'profile'].includes(item.key);
    }
    if (item.key === 'pro_queue') return false;
    return true;
  });

  const handleLanguageToggle = () => {
    const nextLang = i18n.language === 'en' ? 'ar' : 'en';
    i18n.changeLanguage(nextLang);
    document.documentElement.dir = nextLang === 'ar' ? 'rtl' : 'ltr';
  };

  return (
    <div className="flex h-screen w-full bg-background overflow-hidden" dir={isRtl ? 'rtl' : 'ltr'}>
      <GlobalNotificationListener />
      <AssignmentBanner />
      <QuickUpdateWidget />
      {/* Mobile Menu Overlay */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 bg-background/80 backdrop-blur-sm z-40 lg:hidden"
          />
        )}
      </AnimatePresence>

      {/* Sidebar */}
      <motion.aside
        initial={false}
        animate={{ width: collapsed ? 80 : 280 }}
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex flex-col bg-sidebar border-r border-border h-full transition-transform duration-300 lg:relative lg:translate-x-0",
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        <div className="flex h-20 items-center justify-between px-6">
          {!collapsed && (
            <motion.h1
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="text-xl font-syne font-bold text-primary tracking-wider"
            >
              OSBIC STAFF
            </motion.h1>
          )}
          <button
            onClick={() => {
              if (window.innerWidth < 1024) {
                setMobileMenuOpen(false);
              } else {
                setCollapsed(!collapsed);
              }
            }}
            className="p-2 rounded-lg hover:bg-foreground/5 text-muted-foreground transition-colors"
          >
            {window.innerWidth < 1024 ? <X size={20} /> : (collapsed ? <ChevronRight size={20} /> : <ChevronLeft size={20} />)}
          </button>
        </div>

        <nav className="flex-1 px-4 space-y-2 mt-4 overflow-y-auto">
          {navItems.map((item) => {
            if (item.type === 'group') {
              return (
                <NavGroupSection
                  key={item.key}
                  entry={item}
                  collapsed={collapsed}
                  setCollapsed={setCollapsed}
                  location={location}
                  onMobileClose={() => {
                    if (window.innerWidth < 1024) setMobileMenuOpen(false);
                  }}
                />
              );
            }

            return (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.path === '/employee' || item.path === '/employee/marketing'}
                className={({ isActive }) =>
                  cn(
                    "flex items-center gap-3 px-3 py-3 rounded-xl transition-all duration-200 group text-sm font-medium",
                    isActive 
                      ? "bg-primary/10 text-primary border border-primary/20 shadow-[0_0_15px_rgba(var(--primary),0.1)]" 
                      : "text-muted-foreground hover:bg-foreground/5 hover:text-foreground"
                  )
                }
              >
                <item.icon size={20} className={cn("shrink-0")} />
                {!collapsed && (
                  <motion.span
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                  >
                    {item.label || t(`sidebar.${item.key}`)}
                  </motion.span>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="p-4 border-t border-border space-y-1">
          <button
            onClick={handleLanguageToggle}
            className="flex items-center gap-3 w-full px-3 py-3 rounded-xl text-muted-foreground hover:bg-foreground/5 hover:text-foreground transition-all text-sm"
          >
            <Globe size={20} />
            {!collapsed && <span>{i18n.language.toUpperCase()}</span>}
          </button>
          <button
            onClick={() => signOut()}
            className="flex items-center gap-3 w-full px-3 py-3 rounded-xl text-destructive hover:bg-destructive/10 transition-all text-sm"
          >
            <LogOut size={20} />
            {!collapsed && <span>{t('common.logout')}</span>}
          </button>
        </div>
      </motion.aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col h-full overflow-hidden w-full relative">
        <header className="relative z-30 h-20 flex items-center justify-between px-4 lg:px-8 bg-background/50 backdrop-blur-xl border-b border-border">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg hover:bg-foreground/5 text-foreground transition-colors"
            >
              <Menu size={24} />
            </button>
            <div className="hidden md:flex items-center gap-4 bg-muted/20 border border-border px-4 py-2 rounded-xl w-64 lg:w-80 group focus-within:border-primary/50 transition-all">
              <Search size={18} className="text-muted-foreground group-focus-within:text-primary transition-colors" />
              <input 
                type="text" 
                placeholder={t('common.search')} 
                className="bg-transparent border-none outline-none text-sm text-foreground w-full placeholder:text-muted-foreground"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 lg:gap-4">
            <TopBarNotifications />
            <div className="w-[1px] h-6 bg-border mx-1 lg:mx-2" />
            <ThemeToggle />

            {/* Branch Badge for Branch Manager */}
            {profile?.is_manager && profile?.branch_id && profile?.role !== 'admin' && (
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-primary/10 border border-primary/30 text-primary text-xs font-bold shadow-sm">
                <Building2 size={13} />
                <span className="hidden sm:inline max-w-[140px] truncate">{selectedBranch?.name || 'Branch Manager'}</span>
                <span className="text-[8px] bg-primary/20 text-primary px-1.5 py-0.5 rounded font-bold uppercase tracking-wider">Manager</span>
              </div>
            )}

            {/* Branch Switcher — Super Admin & Accounts/HR */}
            {(profile?.role === 'admin' || profile?.can_do_accounts || profile?.department === 'hr') && (
              <div className="relative">
                <button
                  onClick={() => setBranchDropdownOpen(o => !o)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-all ${
                    selectedBranchId
                      ? 'bg-primary/10 border-primary/40 text-primary'
                      : 'bg-muted/30 border-border text-muted-foreground hover:text-foreground hover:border-border/60'
                  }`}
                >
                  <MapPin size={12} />
                  <span className="hidden sm:inline max-w-[100px] truncate">
                    {selectedBranch ? selectedBranch.name : (isRtl ? 'جميع الفروع' : 'All Branches')}
                  </span>
                  <ChevronDown size={12} className={`transition-transform ${branchDropdownOpen ? 'rotate-180' : ''}`} />
                </button>

                <AnimatePresence>
                  {branchDropdownOpen && (
                    <>
                      <div className="fixed inset-0 z-40" onClick={() => setBranchDropdownOpen(false)} />
                      <motion.div
                        initial={{ opacity: 0, y: -8, scale: 0.97 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -8, scale: 0.97 }}
                        transition={{ duration: 0.15 }}
                        className={`absolute ${isRtl ? 'left-0' : 'right-0'} top-full mt-2 w-56 bg-card border border-border rounded-2xl shadow-2xl z-50 overflow-hidden`}
                      >
                        <div className="p-1">
                          <button
                            onClick={() => { setSelectedBranchId(null); setBranchDropdownOpen(false); }}
                            className={`w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                              !selectedBranchId ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground'
                            }`}
                          >
                            <Globe size={13} />
                            {isRtl ? 'جميع الفروع' : 'All Branches'}
                            {!selectedBranchId && <span className={`${isRtl ? 'mr-auto ml-0' : 'ml-auto mr-0'} text-[9px] bg-primary/20 text-primary px-1.5 py-0.5 rounded font-bold`}>{isRtl ? 'نشط' : 'ACTIVE'}</span>}
                          </button>
                          {branches.filter(b => b.is_active).map(b => (
                            <button
                              key={b.id}
                              onClick={() => { setSelectedBranchId(b.id); setBranchDropdownOpen(false); }}
                              className={`w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                                selectedBranchId === b.id ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground'
                              }`}
                            >
                              <span className="w-5 h-5 rounded-md bg-primary/10 flex items-center justify-center text-[9px] font-bold text-primary font-mono">{b.code.slice(0,2)}</span>
                              <span className="truncate">{b.name}</span>
                              {selectedBranchId === b.id && <span className={`${isRtl ? 'mr-auto ml-0' : 'ml-auto mr-0'} text-[9px] bg-primary/20 text-primary px-1.5 py-0.5 rounded font-bold`}>{isRtl ? 'نشط' : 'ACTIVE'}</span>}
                            </button>
                          ))}
                        </div>
                      </motion.div>
                    </>
                  )}
                </AnimatePresence>
              </div>
            )}
            
            <button
              onClick={toggleAvailability}
              className={`flex items-center gap-2 px-2 lg:px-3 py-1.5 rounded-full border text-[10px] lg:text-xs font-bold uppercase tracking-widest transition-all ml-1 lg:ml-2 whitespace-nowrap shrink-0 ${
                availability === 'available' 
                  ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20 hover:bg-emerald-500/20' 
                  : 'bg-amber-500/10 text-amber-500 border-amber-500/20 hover:bg-amber-500/20'
              }`}
            >
              <div className={`w-2 h-2 rounded-full shrink-0 ${availability === 'available' ? 'bg-emerald-500' : 'bg-amber-500'}`} />
              <span className="hidden sm:inline whitespace-nowrap">{availability === 'available' ? (isRtl ? 'متاح' : 'Available') : (isRtl ? 'قيد العمل' : 'On-Work')}</span>
            </button>

            <NavLink to="/employee/profile" className="flex items-center gap-2 lg:gap-3 hover:opacity-80 transition-opacity ml-1 lg:ml-2">
              <div className={`${isRtl ? 'text-left' : 'text-right'} hidden md:block`}>
                <p className="text-sm font-bold text-foreground leading-tight truncate max-w-[120px]">{profile?.full_name}</p>
                <p className="text-xs text-muted-foreground uppercase">{profile?.employee_code || (isRtl ? 'موظف' : 'Employee')}</p>
              </div>
              <div className="w-8 h-8 lg:w-10 lg:h-10 rounded-xl bg-primary/20 border border-primary/30 flex items-center justify-center text-primary font-bold text-sm lg:text-lg shrink-0 overflow-hidden">
                {profile?.avatar_url ? (
                  <img src={profile.avatar_url} className="w-full h-full object-cover" alt="Profile" />
                ) : (
                  profile?.full_name?.[0].toUpperCase()
                )}
              </div>
            </NavLink>
          </div>
        </header>

        <div className={`flex-1 min-w-0 overflow-y-auto relative ${
          location.pathname.startsWith('/employee/tasks') ||
          location.pathname.startsWith('/employee/clients') ||
          location.pathname.startsWith('/employee/pipeline')
            ? 'p-2 sm:p-4 lg:p-5'
            : 'p-4 lg:p-8'
        }`}>
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, scale: 0.98, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.98, y: -10 }}
              transition={{ duration: 0.35 }}
              className="h-full min-w-0 w-full"
            >
              <ErrorBoundary>
                <Outlet />
              </ErrorBoundary>
            </motion.div>
          </AnimatePresence>
        </div>
      </main>

      {/* Birthday Celebration Modal */}
      <BirthdayCelebrationModal
        isOpen={showBirthdayModal}
        onClose={handleDismissBirthday}
        employeeName={profile?.full_name || 'Team Member'}
        avatarUrl={profile?.avatar_url}
        gender={(profile as any)?.gender || 'male'}
        department={profile?.department}
        role={profile?.role}
      />
    </div>
  );
};

export default EmployeeLayout;
