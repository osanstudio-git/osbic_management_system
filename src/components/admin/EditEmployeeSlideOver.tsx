import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, CheckCircle, Camera, Loader2, Barcode, AlertTriangle, FileText } from 'lucide-react';
import { useUpdateEmployee } from '../../hooks/admin/useAdminEmployees';
import { useEmployeeAssets } from '../../hooks/employee/useAssets';
import { supabase } from '../../lib/supabase';
import toast from 'react-hot-toast';
import { useBranch } from '../../contexts/BranchContext';
import { useAuth } from '../../contexts/AuthContext';
import { recordBranchTransfer } from '../../hooks/shared/useBranchAttribution';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  employee: any;
}

const EditEmployeeSlideOver = ({ isOpen, onClose, employee }: Props) => {
  const { data: employeeAssets = [] } = useEmployeeAssets(employee?.id);
  const [formData, setFormData] = useState({
    fullName: '',
    email: '',
    phone: '',
    department: 'operations' as 'sales' | 'operations' | 'accounts' | 'pro' | 'marketing' | 'hr' | 'migrate',
    is_migrate_specialist: false,
    migrate_specialty: 'golden_visa' as 'golden_visa' | 'global_visa' | 'both',
    notes: '',
    is_manager: false,
    can_do_sales: false,
    can_do_marketing: false,
    can_do_ops: false,
    can_do_accounts: false,
    is_pro: false,
    is_saudi_rep: false,
    is_sales_head: false,
    can_assign_leads: false,
    is_ops_head: false,
    avatarUrl: '',
    branch_id: '' as string,
    gender: 'male' as 'male' | 'female',
    date_of_birth: '',
    show_birthday_to_team: true,
    job_title: '',
    date_of_joining: '',
    leave_balance: 30,
    basic_salary: 0,
    housing_allowance: 0,
    transport_allowance: 0,
    other_allowance: 0,
    bank_name: '',
    bank_iban: '',
    bank_account_number: '',
    nationality: 'Omani',
    blood_group: '',
    residence_address: '',
    contract_type: 'full_time' as 'full_time' | 'probation' | 'part_time' | 'remote',
    probation_end_date: '',
    notice_period_days: 30,
    labor_card_number: '',
    labor_card_expiry: '',
    emergency_contact_name: '',
    emergency_contact_phone: '',
    emergency_contact_relation: '',
    visa_expiry: '',
    civil_id_expiry: '',
    passport_expiry: '',
  });

  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const { branches } = useBranch();
  const { profile } = useAuth();
  const isMainAdmin = profile?.role === 'admin';
  const { mutate: updateEmployee, isPending } = useUpdateEmployee();

  useEffect(() => {
    if (employee) {
      setFormData({
        fullName: employee.full_name || '',
        email: employee.email || '',
        phone: employee.phone ? employee.phone.replace('+968 ', '') : '',
        department: (employee.department as any) || 'operations',
        is_migrate_specialist: (employee as any).is_migrate_specialist || employee.department === 'migrate' || false,
        migrate_specialty: (employee as any).migrate_specialty || 'golden_visa',
        notes: employee.notes || '',
        is_manager: employee.is_manager || false,
        can_do_sales: employee.can_do_sales || false,
        is_sales_head: (employee as any).is_sales_head || false,
        can_assign_leads: (employee as any).can_assign_leads || false,
        is_ops_head: (employee as any).is_ops_head || false,
        can_do_marketing: (employee as any).can_do_marketing || false,
        can_do_ops: employee.can_do_ops || false,
        can_do_accounts: employee.can_do_accounts || false,
        is_pro: employee.is_pro || false,
        is_saudi_rep: employee.is_saudi_rep || false,
        avatarUrl: employee.avatar_url || '',
        branch_id: employee.branch_id || '',
        gender: (employee.gender || 'male') as 'male' | 'female',
        date_of_birth: employee.date_of_birth || '',
        show_birthday_to_team: employee.show_birthday_to_team !== false,
        job_title: employee.job_title || '',
        date_of_joining: employee.date_of_joining || '',
        leave_balance: employee.leave_balance ?? 30,
        basic_salary: employee.basic_salary ?? 0,
        housing_allowance: employee.housing_allowance ?? 0,
        transport_allowance: employee.transport_allowance ?? 0,
        other_allowance: employee.other_allowance ?? 0,
        bank_name: employee.bank_name || '',
        bank_iban: employee.bank_iban || '',
        bank_account_number: employee.bank_account_number || '',
        nationality: employee.nationality || 'Omani',
        blood_group: employee.blood_group || '',
        residence_address: employee.residence_address || '',
        contract_type: (employee.contract_type || 'full_time') as any,
        probation_end_date: employee.probation_end_date || '',
        notice_period_days: employee.notice_period_days ?? 30,
        labor_card_number: employee.labor_card_number || '',
        labor_card_expiry: employee.labor_card_expiry || '',
        emergency_contact_name: employee.emergency_contact_name || '',
        emergency_contact_phone: employee.emergency_contact_phone || '',
        emergency_contact_relation: employee.emergency_contact_relation || '',
        visa_expiry: employee.visa_expiry || '',
        civil_id_expiry: employee.civil_id_expiry || '',
        passport_expiry: employee.passport_expiry || '',
      });
    }
  }, [employee]);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !employee?.id) return;

    // Validate size and format
    if (file.size > 10 * 1024 * 1024) return toast.error('Photo must be under 10MB');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return toast.error('Only JPG, PNG or WebP allowed');

    setUploadingAvatar(true);
    try {
      const fileExt = file.name.split('.').pop();
      const fileName = `${employee.id}-${Date.now()}.${fileExt}`;
      const filePath = `user-avatars/${fileName}`;

      // 1. Upload to storage bucket
      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(filePath, file);

      if (uploadError) throw uploadError;

      // 2. Get Public URL
      const { data: { publicUrl } } = supabase.storage
        .from('avatars')
        .getPublicUrl(filePath);

      // 3. Update state
      setFormData(prev => ({ ...prev, avatarUrl: publicUrl }));
      toast.success('Photo uploaded! Click Save to apply changes.');
    } catch (err: any) {
      toast.error(err.message || 'Failed to upload photo');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSubmit = () => {
    if (!formData.fullName || !formData.email) {
      toast.error('Name and Email are required');
      return;
    }

    const isBranchChanged = Boolean(
      employee?.branch_id && 
      formData.branch_id && 
      formData.branch_id !== employee.branch_id
    );

    updateEmployee({
      id: employee.id,
      updates: {
        full_name: formData.fullName,
        email: formData.email,
        phone: formData.phone ? `+968 ${formData.phone}` : null,
        department: formData.department,
        is_migrate_specialist: formData.department === 'migrate' || formData.is_migrate_specialist,
        migrate_specialty: formData.department === 'migrate' ? formData.migrate_specialty : null,
        is_manager: formData.is_manager,
        can_do_sales: formData.can_do_sales,
        is_sales_head: formData.is_sales_head,
        can_assign_leads: formData.can_assign_leads,
        is_ops_head: formData.is_ops_head,
        can_do_marketing: formData.can_do_marketing,
        can_do_ops: formData.can_do_ops,
        can_do_accounts: formData.can_do_accounts,
        is_pro: formData.is_pro,
        is_saudi_rep: formData.is_saudi_rep,
        avatar_url: formData.avatarUrl || null,
        branch_id: formData.branch_id || null,
        gender: formData.gender,
        date_of_birth: formData.date_of_birth || null,
        show_birthday_to_team: formData.show_birthday_to_team,
        job_title: formData.job_title || null,
        date_of_joining: formData.date_of_joining || null,
        leave_balance: Number(formData.leave_balance) || 0,
        basic_salary: Number(formData.basic_salary) || 0,
        emergency_contact_name: formData.emergency_contact_name || null,
        emergency_contact_phone: formData.emergency_contact_phone || null,
        visa_expiry: formData.visa_expiry || null,
        civil_id_expiry: formData.civil_id_expiry || null,
        passport_expiry: formData.passport_expiry || null,
        ...(formData.housing_allowance ? { housing_allowance: Number(formData.housing_allowance) } : {}),
        ...(formData.transport_allowance ? { transport_allowance: Number(formData.transport_allowance) } : {}),
        ...(formData.other_allowance ? { other_allowance: Number(formData.other_allowance) } : {}),
        ...(formData.bank_name ? { bank_name: formData.bank_name } : {}),
        ...(formData.bank_iban ? { bank_iban: formData.bank_iban } : {}),
        ...(formData.bank_account_number ? { bank_account_number: formData.bank_account_number } : {}),
        ...(formData.nationality ? { nationality: formData.nationality } : {}),
        ...(formData.blood_group ? { blood_group: formData.blood_group } : {}),
        ...(formData.residence_address ? { residence_address: formData.residence_address } : {}),
        ...(formData.contract_type && formData.contract_type !== 'full_time' ? { contract_type: formData.contract_type } : {}),
        ...(formData.probation_end_date ? { probation_end_date: formData.probation_end_date } : {}),
        ...(formData.notice_period_days && Number(formData.notice_period_days) !== 30 ? { notice_period_days: Number(formData.notice_period_days) } : {}),
        ...(formData.labor_card_number ? { labor_card_number: formData.labor_card_number } : {}),
        ...(formData.labor_card_expiry ? { labor_card_expiry: formData.labor_card_expiry } : {}),
        ...(formData.emergency_contact_relation ? { emergency_contact_relation: formData.emergency_contact_relation } : {}),
      } as any
    }, {
      onSuccess: () => {
        if (isBranchChanged) {
          recordBranchTransfer(employee.id, employee.branch_id, formData.branch_id);
          toast.success('Employee transferred to new branch! Historical data prior to today remains with previous branch.');
        } else {
          toast.success('Profile updated successfully!');
        }
        onClose();
      },
      onError: (err: any) => {
        toast.error(err.message || 'Update failed');
      }
    });
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50"
          />

          <motion.div
            initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 25, stiffness: 200 }}
            className="fixed inset-y-0 right-0 w-full sm:w-[520px] bg-card border-l border-border shadow-2xl z-50 flex flex-col"
          >
            <div className="flex items-center justify-between p-6 border-b border-border">
              <h2 className="text-xl font-syne font-bold text-foreground">Edit Profile</h2>
              <button onClick={onClose} className="p-2 rounded-xl hover:bg-white/5 text-muted-foreground transition-colors"><X size={20} /></button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
               <div className="space-y-4">
                  {/* Profile Image Section */}
                  <div className="flex flex-col items-center gap-3 pb-4 border-b border-border/40">
                    <label className="block text-sm font-medium text-muted-foreground self-start">Profile Photo</label>
                    <div className="relative group">
                      <div className="w-24 h-24 rounded-2xl bg-primary/5 border border-border/80 flex items-center justify-center text-primary text-3xl font-syne font-bold overflow-hidden shadow-inner">
                        {uploadingAvatar ? (
                          <Loader2 className="animate-spin" size={24} />
                        ) : formData.avatarUrl ? (
                          <img src={formData.avatarUrl} className="w-full h-full object-cover" alt="Avatar" />
                        ) : (
                          formData.fullName?.[0]?.toUpperCase() || 'E'
                        )}
                      </div>
                      <label className="absolute -bottom-2 -right-2 p-2 bg-foreground border border-border rounded-xl text-background hover:scale-105 active:scale-95 transition-all shadow-md cursor-pointer">
                        <Camera size={14} />
                        <input
                          type="file"
                          className="hidden"
                          accept="image/*"
                          onChange={handleAvatarUpload}
                          disabled={uploadingAvatar}
                        />
                      </label>
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-muted-foreground mb-1.5">Full Name *</label>
                    <input
                      type="text"
                      value={formData.fullName}
                      onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                      className="w-full bg-white/5 border border-border rounded-xl px-4 py-2.5 text-foreground focus:outline-none focus:border-gold transition-colors"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-muted-foreground mb-1.5">Email Address *</label>
                    <input
                      type="email"
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      className="w-full bg-white/5 border border-border rounded-xl px-4 py-2.5 text-foreground focus:outline-none focus:border-gold transition-colors"
                    />
                  </div>
                  
                  <div>
                    <label className="block text-sm font-medium text-muted-foreground mb-1.5">Department *</label>
                    <select
                      value={formData.department}
                      onChange={(e) => {
                        const dept = e.target.value as any;
                        setFormData({
                          ...formData,
                          department: dept,
                          is_migrate_specialist: dept === 'migrate'
                        });
                      }}
                      className="w-full bg-white/5 border border-border rounded-xl px-4 py-2.5 text-foreground focus:outline-none focus:border-gold transition-colors cursor-pointer"
                    >
                      <option value="operations" className="bg-[#0A0F1E]">Operations</option>
                      <option value="sales" className="bg-[#0A0F1E]">Sales</option>
                      <option value="migrate" className="bg-[#0A0F1E]">OSBIC MIGRATE (Golden & Global Visa)</option>
                      <option value="hr" className="bg-[#0A0F1E]">HR & Administration</option>
                      <option value="marketing" className="bg-[#0A0F1E]">Marketing</option>
                      <option value="accounts" className="bg-[#0A0F1E]">Accounts</option>
                      <option value="pro" className="bg-[#0A0F1E]">PRO</option>
                    </select>
                  </div>

                  {formData.department === 'migrate' && (
                    <div className="p-3 bg-amber-500/10 border border-amber-500/25 rounded-xl space-y-2">
                      <label className="block text-xs font-bold text-amber-400 uppercase tracking-widest">
                        Migrate Specialization *
                      </label>
                      <select
                        value={formData.migrate_specialty}
                        onChange={(e) => setFormData({ ...formData, migrate_specialty: e.target.value as any })}
                        className="w-full bg-[#0A0F1E] border border-amber-500/40 rounded-lg px-3 py-2 text-xs text-foreground focus:outline-none focus:border-amber-400"
                      >
                        <option value="golden_visa">Golden Visa Specialist (Sales + Ops for 10-Yr Investor)</option>
                        <option value="global_visa">Global Visa Specialist (Tourist, Schengen, US/UK, GCC)</option>
                        <option value="both">All Migrate (Both Golden & Global Visas)</option>
                      </select>
                      <p className="text-[10px] text-amber-300/70">
                        Note: Migrate specialists are automatically isolated from standard sales/ops branch reports.
                      </p>
                    </div>
                  )}

                  <div>
                    <label className="block text-sm font-medium text-muted-foreground mb-1.5">Branch *</label>
                    <select
                      value={formData.branch_id}
                      onChange={(e) => setFormData({ ...formData, branch_id: e.target.value })}
                      className="w-full bg-white/5 border border-border rounded-xl px-4 py-2.5 text-foreground focus:outline-none focus:border-gold transition-colors cursor-pointer"
                    >
                      <option value="" className="bg-[#0A0F1E]">— Select Branch —</option>
                      {branches.filter(b => b.is_active).map(b => (
                        <option key={b.id} value={b.id} className="bg-[#0A0F1E]">{b.name} ({b.code})</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-muted-foreground mb-1.5">Phone Number</label>
                    <div className="flex gap-2">
                      <div className="w-24 bg-white/5 border border-border rounded-xl px-4 py-2.5 text-foreground flex items-center justify-center pointer-events-none">+968</div>
                      <input
                        type="tel"
                        value={formData.phone}
                        onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                        className="flex-1 bg-white/5 border border-border rounded-xl px-4 py-2.5 text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-gold transition-colors"
                        placeholder="9123 4567"
                      />
                    </div>
                  </div>

                  {/* Birthday & Recognition Section */}
                  <div className="p-4 rounded-xl bg-gold/5 border border-gold/20 space-y-4">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold uppercase tracking-wider text-gold flex items-center gap-1.5">
                        🎂 Milestones & Greetings
                      </label>
                      <span className="text-[10px] text-muted-foreground">Used for personalized greetings</span>
                    </div>

                    {/* Gender Selection */}
                    <div>
                      <label className="block text-xs font-medium text-muted-foreground mb-1.5">Gender (For Respectful Greetings) *</label>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setFormData({ ...formData, gender: 'male' })}
                          className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-all ${
                            formData.gender === 'male'
                              ? 'bg-primary/20 border-primary text-primary shadow-sm'
                              : 'bg-white/5 border-border text-muted-foreground hover:bg-white/10'
                          }`}
                        >
                          <span>👨</span> Male (Brother)
                        </button>
                        <button
                          type="button"
                          onClick={() => setFormData({ ...formData, gender: 'female' })}
                          className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-all ${
                            formData.gender === 'female'
                              ? 'bg-pink-500/20 border-pink-500 text-pink-400 shadow-sm'
                              : 'bg-white/5 border-border text-muted-foreground hover:bg-white/10'
                          }`}
                        >
                          <span>👩</span> Female (Sister)
                        </button>
                      </div>
                    </div>

                    {/* Date of Birth */}
                    <div>
                      <label className="block text-xs font-medium text-muted-foreground mb-1.5">Date of Birth</label>
                      <input
                        type="date"
                        value={formData.date_of_birth}
                        onChange={(e) => setFormData({ ...formData, date_of_birth: e.target.value })}
                        className="w-full bg-white/5 border border-border rounded-xl px-4 py-2 text-foreground focus:outline-none focus:border-gold transition-colors text-sm"
                      />
                      <p className="text-[10px] text-muted-foreground mt-1">Colleagues will only see month & day (age remains 100% private).</p>
                    </div>

                    {/* Share with Colleagues Toggle */}
                    <div className="flex items-center justify-between pt-1 border-t border-white/5">
                      <div>
                        <p className="text-xs font-medium text-foreground">Broadcast to Team</p>
                        <p className="text-[9px] text-muted-foreground">Show birthday banner to colleagues on their dashboard</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, show_birthday_to_team: !formData.show_birthday_to_team })}
                        className={`w-10 h-5 flex items-center rounded-full p-0.5 cursor-pointer transition-colors duration-200 ${
                          formData.show_birthday_to_team ? 'bg-gold' : 'bg-white/10'
                        }`}
                      >
                        <div
                          className={`bg-card w-4 h-4 rounded-full shadow-md transform duration-200 ease-in-out ${
                            formData.show_birthday_to_team ? 'translate-x-5' : ''
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                  
                  {/* HR & Employment Details Section */}
                  <div className="p-4 rounded-xl bg-blue-500/5 border border-blue-500/20 space-y-4">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold uppercase tracking-wider text-blue-400 flex items-center gap-1.5">
                        💼 HR & Employment Details
                      </label>
                      <span className="text-[10px] text-muted-foreground">Managed by Admin & HR</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-muted-foreground mb-1">Job Title / Designation</label>
                        <input
                          type="text"
                          value={formData.job_title}
                          onChange={(e) => setFormData({ ...formData, job_title: e.target.value })}
                          className="w-full bg-white/5 border border-border rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-blue-500 transition-colors text-xs"
                          placeholder="e.g. Senior Consultant, Video Editor"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-muted-foreground mb-1">Date of Joining</label>
                        <input
                          type="date"
                          value={formData.date_of_joining}
                          onChange={(e) => setFormData({ ...formData, date_of_joining: e.target.value })}
                          className="w-full bg-white/5 border border-border rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-blue-500 transition-colors text-xs"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-muted-foreground mb-1">Leave Balance (Days)</label>
                        <input
                          type="number"
                          min="0"
                          value={formData.leave_balance}
                          onChange={(e) => setFormData({ ...formData, leave_balance: Number(e.target.value) })}
                          className="w-full bg-white/5 border border-border rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-blue-500 transition-colors text-xs font-mono"
                          placeholder="30"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-muted-foreground mb-1">Basic Salary (OMR)</label>
                        <input
                          type="number"
                          min="0"
                          step="0.001"
                          value={formData.basic_salary}
                          onChange={(e) => setFormData({ ...formData, basic_salary: Number(e.target.value) })}
                          className="w-full bg-white/5 border border-border rounded-xl px-3 py-2 text-foreground focus:outline-none focus:border-blue-500 transition-colors text-xs font-mono"
                          placeholder="OMR 0.000"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-white/5">
                      <div>
                        <label className="block text-[11px] font-medium text-muted-foreground mb-1">Visa Expiry</label>
                        <input
                          type="date"
                          value={formData.visa_expiry}
                          onChange={(e) => setFormData({ ...formData, visa_expiry: e.target.value })}
                          className="w-full bg-white/5 border border-border rounded-xl px-2.5 py-1.5 text-foreground focus:outline-none focus:border-blue-500 transition-colors text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-muted-foreground mb-1">Civil ID Expiry</label>
                        <input
                          type="date"
                          value={formData.civil_id_expiry}
                          onChange={(e) => setFormData({ ...formData, civil_id_expiry: e.target.value })}
                          className="w-full bg-white/5 border border-border rounded-xl px-2.5 py-1.5 text-foreground focus:outline-none focus:border-blue-500 transition-colors text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-muted-foreground mb-1">Passport Expiry</label>
                        <input
                          type="date"
                          value={formData.passport_expiry}
                          onChange={(e) => setFormData({ ...formData, passport_expiry: e.target.value })}
                          className="w-full bg-white/5 border border-border rounded-xl px-2.5 py-1.5 text-foreground focus:outline-none focus:border-blue-500 transition-colors text-xs"
                        />
                      </div>
                    </div>

                    {/* Extended Identity & Contract */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-white/5">
                      <div>
                        <label className="block text-[11px] font-medium text-muted-foreground mb-1">Nationality</label>
                        <input
                          type="text"
                          value={formData.nationality}
                          onChange={(e) => setFormData({ ...formData, nationality: e.target.value })}
                          placeholder="e.g. Omani, Indian"
                          className="w-full bg-white/5 border border-border rounded-xl px-2.5 py-1.5 text-foreground focus:outline-none focus:border-blue-500 transition-colors text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-muted-foreground mb-1">Blood Group</label>
                        <input
                          type="text"
                          value={formData.blood_group}
                          onChange={(e) => setFormData({ ...formData, blood_group: e.target.value })}
                          placeholder="e.g. O+, A+"
                          className="w-full bg-white/5 border border-border rounded-xl px-2.5 py-1.5 text-foreground focus:outline-none focus:border-blue-500 transition-colors text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-muted-foreground mb-1">Contract Type</label>
                        <select
                          value={formData.contract_type}
                          onChange={(e) => setFormData({ ...formData, contract_type: e.target.value as any })}
                          className="w-full bg-[#0A0F1E] border border-border rounded-xl px-2.5 py-1.5 text-foreground focus:outline-none focus:border-blue-500 transition-colors text-xs"
                        >
                          <option value="full_time">Full Time</option>
                          <option value="probation">Probationary</option>
                          <option value="part_time">Part Time</option>
                          <option value="remote">Remote</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 pt-2 border-t border-white/5">
                      <div>
                        <label className="block text-[11px] font-medium text-muted-foreground mb-1">Labor Card Number</label>
                        <input
                          type="text"
                          value={formData.labor_card_number}
                          onChange={(e) => setFormData({ ...formData, labor_card_number: e.target.value })}
                          placeholder="MOL Labor Card No"
                          className="w-full bg-white/5 border border-border rounded-xl px-2.5 py-1.5 text-foreground focus:outline-none focus:border-blue-500 transition-colors text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-muted-foreground mb-1">Labor Card Expiry</label>
                        <input
                          type="date"
                          value={formData.labor_card_expiry}
                          onChange={(e) => setFormData({ ...formData, labor_card_expiry: e.target.value })}
                          className="w-full bg-white/5 border border-border rounded-xl px-2.5 py-1.5 text-foreground focus:outline-none focus:border-blue-500 transition-colors text-xs"
                        />
                      </div>
                    </div>

                    {/* WPS Payroll Structure */}
                    <div className="pt-2 border-t border-white/5 space-y-2">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 block">
                        💰 WPS Payroll & Allowances (OMR)
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[10px] text-muted-foreground mb-0.5">Housing</label>
                          <input
                            type="number"
                            min="0"
                            step="0.001"
                            value={formData.housing_allowance}
                            onChange={(e) => setFormData({ ...formData, housing_allowance: Number(e.target.value) })}
                            className="w-full bg-white/5 border border-border rounded-xl px-2 py-1 text-foreground focus:outline-none focus:border-blue-500 transition-colors text-xs font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-muted-foreground mb-0.5">Transport</label>
                          <input
                            type="number"
                            min="0"
                            step="0.001"
                            value={formData.transport_allowance}
                            onChange={(e) => setFormData({ ...formData, transport_allowance: Number(e.target.value) })}
                            className="w-full bg-white/5 border border-border rounded-xl px-2 py-1 text-foreground focus:outline-none focus:border-blue-500 transition-colors text-xs font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-muted-foreground mb-0.5">Other</label>
                          <input
                            type="number"
                            min="0"
                            step="0.001"
                            value={formData.other_allowance}
                            onChange={(e) => setFormData({ ...formData, other_allowance: Number(e.target.value) })}
                            className="w-full bg-white/5 border border-border rounded-xl px-2 py-1 text-foreground focus:outline-none focus:border-blue-500 transition-colors text-xs font-mono"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                        <div>
                          <label className="block text-[10px] text-muted-foreground mb-0.5">Bank Name</label>
                          <input
                            type="text"
                            value={formData.bank_name}
                            onChange={(e) => setFormData({ ...formData, bank_name: e.target.value })}
                            placeholder="e.g. Bank Muscat"
                            className="w-full bg-white/5 border border-border rounded-xl px-2.5 py-1 text-foreground focus:outline-none focus:border-blue-500 transition-colors text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-muted-foreground mb-0.5">Bank IBAN</label>
                          <input
                            type="text"
                            value={formData.bank_iban}
                            onChange={(e) => setFormData({ ...formData, bank_iban: e.target.value })}
                            placeholder="OM00..."
                            className="w-full bg-white/5 border border-border rounded-xl px-2.5 py-1 text-foreground focus:outline-none focus:border-blue-500 transition-colors text-xs font-mono"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-white/5">
                      <div>
                        <label className="block text-[10px] text-muted-foreground mb-0.5">Emergency Contact</label>
                        <input
                          type="text"
                          value={formData.emergency_contact_name}
                          onChange={(e) => setFormData({ ...formData, emergency_contact_name: e.target.value })}
                          className="w-full bg-white/5 border border-border rounded-xl px-2.5 py-1.5 text-foreground focus:outline-none focus:border-blue-500 transition-colors text-xs"
                          placeholder="Contact person"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-muted-foreground mb-0.5">Emergency Phone</label>
                        <input
                          type="tel"
                          value={formData.emergency_contact_phone}
                          onChange={(e) => setFormData({ ...formData, emergency_contact_phone: e.target.value })}
                          className="w-full bg-white/5 border border-border rounded-xl px-2.5 py-1.5 text-foreground focus:outline-none focus:border-blue-500 transition-colors text-xs"
                          placeholder="+968 ..."
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-muted-foreground mb-0.5">Relation</label>
                        <input
                          type="text"
                          value={formData.emergency_contact_relation}
                          onChange={(e) => setFormData({ ...formData, emergency_contact_relation: e.target.value })}
                          className="w-full bg-white/5 border border-border rounded-xl px-2.5 py-1.5 text-foreground focus:outline-none focus:border-blue-500 transition-colors text-xs"
                          placeholder="e.g. Brother, Spouse"
                        />
                      </div>
                    </div>
                  </div>

                  {isMainAdmin && (
                  <div className="space-y-4 pt-4 border-t border-border">
                    <h4 className="text-sm font-bold text-foreground">Permissions & Roles</h4>
                    
                    {/* Branch Manager Toggle */}
                    <div className="flex items-center justify-between p-3 rounded-xl bg-purple-500/10 border border-purple-500/20">
                      <div>
                        <span className="text-xs font-bold text-purple-400 flex items-center gap-1.5">
                          Branch Manager (Branch Head Position)
                        </span>
                        <span className="text-[10px] text-muted-foreground block">
                          Appoints this employee as the managing head for their selected branch with full branch supervision.
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, is_manager: !formData.is_manager })}
                        className={`w-11 h-6 flex items-center rounded-full p-1 cursor-pointer transition-colors duration-200 ${formData.is_manager ? 'bg-purple-500' : 'bg-white/10'}`}
                      >
                        <div className={`bg-card w-4 h-4 rounded-full shadow-md transform duration-200 ease-in-out ${formData.is_manager ? 'translate-x-5' : ''}`} />
                      </button>
                    </div>

                    {/* Saudi & GCC B2B Representative Toggle */}
                    <div className="flex items-center justify-between p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                      <div>
                        <span className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                          🇸🇦 Saudi & GCC B2B Representative
                        </span>
                        <span className="text-[10px] text-muted-foreground block">
                          Dedicated Saudi/GCC representative. Sets primary workspace to Saudi & B2B Hub.
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, is_saudi_rep: !formData.is_saudi_rep, can_do_sales: true })}
                        className={`w-11 h-6 flex items-center rounded-full p-1 cursor-pointer transition-colors duration-200 ${formData.is_saudi_rep ? 'bg-emerald-500' : 'bg-white/10'}`}
                      >
                        <div className={`bg-card w-4 h-4 rounded-full shadow-md transform duration-200 ease-in-out ${formData.is_saudi_rep ? 'translate-x-5' : ''}`} />
                      </button>
                    </div>

                    {/* Can do Sales Toggle */}
                    <div className="flex items-center justify-between p-3 rounded-xl bg-white/5 border border-border">
                      <div>
                        <p className="text-sm font-medium text-foreground">Can do Sales</p>
                        <p className="text-[10px] text-muted-foreground/60">Enables CRM access, leads, and quotations</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, can_do_sales: !formData.can_do_sales })}
                        className={`w-11 h-6 flex items-center rounded-full p-1 cursor-pointer transition-colors duration-200 ${formData.can_do_sales ? 'bg-primary' : 'bg-white/10'}`}
                      >
                        <div className={`bg-card w-4 h-4 rounded-full shadow-md transform duration-200 ease-in-out ${formData.can_do_sales ? 'translate-x-5' : ''}`} />
                      </button>
                    </div>

                    {/* Sales Head Toggle */}
                    <div className="flex items-center justify-between p-3 rounded-xl bg-amber-500/10 border border-amber-500/20">
                      <div>
                        <span className="text-xs font-bold text-amber-400 flex items-center gap-1.5">
                          👑 Sales Head / Team Lead
                        </span>
                        <span className="text-[10px] text-muted-foreground block">
                          Full team visibility: see all sales reps' metrics, switch views, and manage pipeline.
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, is_sales_head: !formData.is_sales_head })}
                        className={`w-11 h-6 flex items-center rounded-full p-1 cursor-pointer transition-colors duration-200 ${formData.is_sales_head ? 'bg-amber-500' : 'bg-white/10'}`}
                      >
                        <div className={`bg-card w-4 h-4 rounded-full shadow-md transform duration-200 ease-in-out ${formData.is_sales_head ? 'translate-x-5' : ''}`} />
                      </button>
                    </div>

                    {/* Lead Coordinator / Allocator Toggle */}
                    <div className="flex items-center justify-between p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/20">
                      <div>
                        <span className="text-xs font-bold text-indigo-400 flex items-center gap-1.5">
                          🎯 Lead Coordinator / Lead Allocator
                        </span>
                        <span className="text-[10px] text-muted-foreground block">
                          Enables Lead Reassignment columns to assign and transfer leads among team members.
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, can_assign_leads: !formData.can_assign_leads })}
                        className={`w-11 h-6 flex items-center rounded-full p-1 cursor-pointer transition-colors duration-200 ${formData.can_assign_leads ? 'bg-indigo-500' : 'bg-white/10'}`}
                      >
                        <div className={`bg-card w-4 h-4 rounded-full shadow-md transform duration-200 ease-in-out ${formData.can_assign_leads ? 'translate-x-5' : ''}`} />
                      </button>
                    </div>

                    {/* Ops Head / Operations Lead Toggle */}
                    <div className="flex items-center justify-between p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                      <div>
                        <span className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                          ⚙️ Operations Head / Ops Lead
                        </span>
                        <span className="text-[10px] text-muted-foreground block">
                          Full team operations oversight: monitor active jobs, PRO queues, workflow steps, and bottlenecks.
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, is_ops_head: !formData.is_ops_head })}
                        className={`w-11 h-6 flex items-center rounded-full p-1 cursor-pointer transition-colors duration-200 ${formData.is_ops_head ? 'bg-emerald-500' : 'bg-white/10'}`}
                      >
                        <div className={`bg-card w-4 h-4 rounded-full shadow-md transform duration-200 ease-in-out ${formData.is_ops_head ? 'translate-x-5' : ''}`} />
                      </button>
                    </div>

                    {/* Can do Marketing Toggle */}
                    <div className="flex items-center justify-between p-3 rounded-xl bg-white/5 border border-border">
                      <div>
                        <p className="text-sm font-medium text-foreground">Can do Marketing</p>
                        <p className="text-[10px] text-muted-foreground/60">Enables Marketing & Acquisition Hub, campaign ROI, and ad attribution</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, can_do_marketing: !formData.can_do_marketing })}
                        className={`w-11 h-6 flex items-center rounded-full p-1 cursor-pointer transition-colors duration-200 ${formData.can_do_marketing ? 'bg-primary' : 'bg-white/10'}`}
                      >
                        <div className={`bg-card w-4 h-4 rounded-full shadow-md transform duration-200 ease-in-out ${formData.can_do_marketing ? 'translate-x-5' : ''}`} />
                      </button>
                    </div>

                    {/* Can do Operations Toggle */}
                    <div className="flex items-center justify-between p-3 rounded-xl bg-white/5 border border-border">
                      <div>
                        <p className="text-sm font-medium text-foreground">Can do Operations</p>
                        <p className="text-[10px] text-muted-foreground/60">Enables job steps, tasks, and document management</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, can_do_ops: !formData.can_do_ops })}
                        className={`w-11 h-6 flex items-center rounded-full p-1 cursor-pointer transition-colors duration-200 ${formData.can_do_ops ? 'bg-primary' : 'bg-white/10'}`}
                      >
                        <div className={`bg-card w-4 h-4 rounded-full shadow-md transform duration-200 ease-in-out ${formData.can_do_ops ? 'translate-x-5' : ''}`} />
                      </button>
                    </div>

                    {/* Can do Accounts Toggle */}
                    <div className="flex items-center justify-between p-3 rounded-xl bg-white/5 border border-border">
                      <div>
                        <p className="text-sm font-medium text-foreground">Can do Accounts</p>
                        <p className="text-[10px] text-muted-foreground/60">Enables accounts workflow and verification</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, can_do_accounts: !formData.can_do_accounts })}
                        className={`w-11 h-6 flex items-center rounded-full p-1 cursor-pointer transition-colors duration-200 ${formData.can_do_accounts ? 'bg-primary' : 'bg-white/10'}`}
                      >
                        <div className={`bg-card w-4 h-4 rounded-full shadow-md transform duration-200 ease-in-out ${formData.can_do_accounts ? 'translate-x-5' : ''}`} />
                      </button>
                    </div>

                    {/* Is PRO Toggle */}
                    <div className="flex items-center justify-between p-3 rounded-xl bg-white/5 border border-border">
                      <div>
                        <p className="text-sm font-medium text-foreground">Is PRO</p>
                        <p className="text-[10px] text-muted-foreground/60">Enables PRO Work Queue access and agent assignments</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, is_pro: !formData.is_pro })}
                        className={`w-11 h-6 flex items-center rounded-full p-1 cursor-pointer transition-colors duration-200 ${formData.is_pro ? 'bg-primary' : 'bg-white/10'}`}
                      >
                        <div className={`bg-card w-4 h-4 rounded-full shadow-md transform duration-200 ease-in-out ${formData.is_pro ? 'translate-x-5' : ''}`} />
                      </button>
                    </div>
                  </div>
                  )}

                  {/* Hardware Custody & Offboarding Protection */}
                  <div className="p-4 rounded-2xl bg-white/5 border border-border space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Barcode size={16} className="text-primary" />
                        <span className="text-xs font-bold text-foreground">Hardware Custody ({employeeAssets.length} items)</span>
                      </div>
                      <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border ${
                        employeeAssets.length > 0 
                          ? 'bg-primary/10 text-primary border-primary/25' 
                          : 'bg-muted/30 text-muted-foreground border-border'
                      }`}>
                        {employeeAssets.length > 0 ? `${employeeAssets.length} Assigned` : 'No Custody'}
                      </span>
                    </div>

                    {employeeAssets.length > 0 ? (
                      <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                        {employeeAssets.map(item => (
                          <div key={item.id} className="p-2 rounded-xl bg-card border border-border flex items-center justify-between text-xs">
                            <div className="min-w-0">
                              <p className="font-bold text-foreground text-xs truncate">{item.asset?.name || 'Equipment'}</p>
                              <p className="text-[10px] font-mono text-muted-foreground">
                                {item.asset?.asset_tag} {item.asset?.serial_number && `• S/N: ${item.asset.serial_number}`}
                              </p>
                            </div>
                            <span className="text-[9px] font-bold uppercase px-1.5 py-0.2 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shrink-0">
                              {item.handover_condition}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground italic">No hardware custody currently assigned to this employee.</p>
                    )}
                  </div>
               </div>
            </div>

            <div className="p-6 border-t border-border flex gap-3">
              <button 
                onClick={onClose} 
                className="px-6 py-3 rounded-xl border border-border text-foreground font-bold hover:bg-white/5 transition-colors"
                disabled={isPending}
              >Cancel</button>
              <button 
                onClick={handleSubmit} 
                className="flex-1 bg-primary text-[#0A0F1E] font-bold rounded-xl py-3 hover:bg-primary/90 transition-colors shadow-lg shadow-gold/20"
                disabled={isPending}
              >{isPending ? 'Saving...' : 'Save Changes'}</button>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
};

export default EditEmployeeSlideOver;
