import React, { useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Mail,
  MailPlus,
  Pencil,
  QrCode,
  Shield,
  SlidersHorizontal,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useCafe } from '../context/CafeContext';
import { Employee, PermissionsMap, StaffInvite, StaffRole, UserProfile } from '../types/cafe';
import { formatMoney, getPermissionsForRole } from '../utils/cafeMath';
import { ROLE_LABELS, tr } from '../constants/i18n';
import { compressImageFile } from '../utils/imageHelper';
import { DraggableModal } from './DraggableModal';
import { FormattedNumberInput } from './FormattedNumberInput';
import { ConfirmModal } from './ConfirmModal';
import { ShareLinkModal } from './ShareLinkModal';
import {
  countEnabledModules,
  isCustomPermissions,
  MODULE_PERMISSION_SPECS,
  PermissionsMatrixEditor,
  sanitizePermissionsMap,
} from './PermissionsMatrixEditor';

const POSITION_OPTIONS: { value: string; lo: string; en: string; suggestedRole: StaffRole }[] = [
  { value: 'ເຈົ້າຂອງ', lo: 'ເຈົ້າຂອງຮ້ານ', en: 'Owner', suggestedRole: 'owner' },
  { value: 'ຜູ້ຈັດການ', lo: 'ຜູ້ຈັດການ', en: 'Manager', suggestedRole: 'manager' },
  { value: 'ບໍລິການ', lo: 'ບໍລິການ (ເສີບ)', en: 'Service / Server', suggestedRole: 'cashier' },
  { value: 'ຜູ້ຊ່ວຍ', lo: 'ຜູ້ຊ່ວຍ', en: 'Assistant', suggestedRole: 'cashier' },
  { value: 'ບັນຊີ', lo: 'ບັນຊີ', en: 'Accountant', suggestedRole: 'manager' },
  { value: 'ຜູ້ຂາຍ / ແຄັດເຊຍ', lo: 'ຜູ້ຂາຍ / ແຄັດເຊຍ', en: 'Cashier / Sales', suggestedRole: 'cashier' },
  { value: 'ບາຣິສຕ້າ', lo: 'ບາຣິສຕ້າ', en: 'Barista', suggestedRole: 'barista' },
  { value: 'ພໍ່ຄົວ / ແມ່ຄົວ', lo: 'ພໍ່ຄົວ / ແມ່ຄົວ', en: 'Chef / Kitchen', suggestedRole: 'kitchen' },
  { value: 'ສາງວັດຖຸດິບ', lo: 'ສາງວັດຖຸດິບ', en: 'Store / Inventory', suggestedRole: 'store' },
  { value: '__other__', lo: 'ອື່ນໆ (ພິມເອງ)', en: 'Other (custom)', suggestedRole: 'cashier' },
];

const AvatarCircle: React.FC<{ name: string; photoUrl?: string; size?: 'sm' | 'md' | 'lg' }> = ({
  name,
  photoUrl,
  size = 'md',
}) => {
  const cls =
    size === 'sm' ? 'w-8 h-8 text-xs' : size === 'lg' ? 'w-16 h-16 text-lg' : 'w-10 h-10 text-sm';
  const initials = (name || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0] || '')
    .join('')
    .toUpperCase();

  if (photoUrl) {
    return (
      <img
        src={photoUrl}
        alt={name}
        className={`${cls} rounded-full object-cover border border-[#E5DFD3] shrink-0 bg-[#FAF7F2]`}
        referrerPolicy="no-referrer"
      />
    );
  }
  return (
    <div
      className={`${cls} rounded-full bg-[#14532D]/10 text-[#14532D] font-bold flex items-center justify-center border border-[#14532D]/20 shrink-0`}
    >
      {initials || '?'}
    </div>
  );
};

export const EmployeesView: React.FC = () => {
  const {
    language,
    firebaseUser,
    userProfile,
    activeBranchId,
    branches,
    settings,
    employees,
    staffUsers,
    staffInvites,
    saveEmployee,
    deleteEmployee,
    saveStaffInvite,
    deleteStaffInvite,
    updateStaffUser,
    deleteStaffUser,
    hasPermission,
  } = useCafe();

  const isOwner = userProfile?.role === 'owner';
  const canManageAccess = isOwner || hasPermission('settings', 'edit');
  const canEditEmp = isOwner || hasPermission('employees', 'edit');
  const canDeleteEmp = isOwner || hasPermission('employees', 'delete');
  const baseCurrency = settings?.baseCurrency || 'LAK';

  const roleChoices: StaffRole[] = isOwner
    ? ['owner', 'manager', 'cashier', 'barista', 'kitchen', 'store']
    : ['manager', 'cashier', 'barista', 'kitchen', 'store'];

  // Invite modal state
  const [inviteOpen, setInviteOpen] = useState(false);
  const [invEmail, setInvEmail] = useState('');
  const [invName, setInvName] = useState('');
  const [invPhoto, setInvPhoto] = useState('');
  const [invRole, setInvRole] = useState<StaffRole>('cashier');
  const [invBranch, setInvBranch] = useState(activeBranchId);
  const [invPermissions, setInvPermissions] = useState<PermissionsMap>(() =>
    getPermissionsForRole('cashier')
  );
  const invFileRef = useRef<HTMLInputElement | null>(null);

  // Per-user granular permissions modal state
  const [permUser, setPermUser] = useState<UserProfile | null>(null);
  const [permRole, setPermRole] = useState<StaffRole>('cashier');
  const [permBranch, setPermBranch] = useState<string>('all');
  const [permActive, setPermActive] = useState<boolean>(true);
  const [permMap, setPermMap] = useState<PermissionsMap>({});
  const [savingPerm, setSavingPerm] = useState(false);

  // Employee modal state
  const [empOpen, setEmpOpen] = useState(false);
  const [editingEmp, setEditingEmp] = useState<Employee | null>(null);
  const [empName, setEmpName] = useState('');
  const [empPosSelect, setEmpPosSelect] = useState('ບໍລິການ');
  const [empPosCustom, setEmpPosCustom] = useState('');
  const [empPhone, setEmpPhone] = useState('');
  const [empBranch, setEmpBranch] = useState(activeBranchId);
  const [empSalary, setEmpSalary] = useState(2500000);
  const [empPhoto, setEmpPhoto] = useState('');
  const [empAllowLogin, setEmpAllowLogin] = useState(false);
  const [empEmail, setEmpEmail] = useState('');
  const [empRole, setEmpRole] = useState<StaffRole>('cashier');
  const [empPermissions, setEmpPermissions] = useState<PermissionsMap>(() =>
    sanitizePermissionsMap(getPermissionsForRole('cashier'))
  );
  const [empActive, setEmpActive] = useState(true);
  const empFileRef = useRef<HTMLInputElement | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  // Quick avatar upload for existing staff user
  const [photoTargetUid, setPhotoTargetUid] = useState<string | null>(null);
  const staffPhotoRef = useRef<HTMLInputElement | null>(null);

  // Confirm delete state
  const [confirmDelete, setConfirmDelete] = useState<
    | { kind: 'user'; item: UserProfile }
    | { kind: 'invite'; item: StaffInvite }
    | { kind: 'employee'; item: Employee }
    | null
  >(null);

  const [notice, setNotice] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 2800);
  };

  const handlePhotoPick = async (file: File | undefined, onDone: (dataUrl: string) => void) => {
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const dataUrl = await compressImageFile(file, 360, 0.78);
      onDone(dataUrl);
    } catch {
      showNotice(tr(language, 'ບໍ່ສາມາດໂຫຼດຮູບພາບໄດ້', 'Failed to process image'));
    } finally {
      setUploadingPhoto(false);
    }
  };

  const openInviteModal = (existing?: StaffInvite) => {
    if (existing) {
      setInvEmail(existing.email);
      setInvName(existing.displayName);
      setInvPhoto(existing.photoUrl || '');
      setInvRole(existing.role);
      setInvBranch(existing.branchId);
      setInvPermissions(
        existing.role === 'owner'
          ? getPermissionsForRole('owner')
          : sanitizePermissionsMap(existing.permissions || getPermissionsForRole(existing.role))
      );
    } else {
      setInvEmail('');
      setInvName('');
      setInvPhoto('');
      setInvRole('cashier');
      setInvBranch(activeBranchId);
      setInvPermissions(sanitizePermissionsMap(getPermissionsForRole('cashier')));
    }
    setInviteOpen(true);
  };

  const openUserPermModal = (u: UserProfile) => {
    setPermUser(u);
    setPermRole(u.role);
    setPermBranch(u.branchId || 'all');
    setPermActive(u.isActive !== false);
    setPermMap(
      u.role === 'owner'
        ? getPermissionsForRole('owner')
        : sanitizePermissionsMap(u.permissions || getPermissionsForRole(u.role))
    );
  };

  const handleSaveUserPerms = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!permUser || savingPerm) return;
    setSavingPerm(true);
    try {
      const nextPerms =
        permRole === 'owner'
          ? getPermissionsForRole('owner')
          : sanitizePermissionsMap(permMap);
      const nextBranch = permRole === 'owner' ? 'all' : permBranch;
      await updateStaffUser(permUser.uid, {
        role: permRole,
        branchId: nextBranch,
        isActive: permActive,
        permissions: nextPerms,
      });
      // Also sync matching staffInvite if present
      const matchingInvite = staffInvites.find(
        (inv) => inv.email.trim().toLowerCase() === permUser.email.trim().toLowerCase()
      );
      if (matchingInvite) {
        await saveStaffInvite({
          email: matchingInvite.email,
          displayName: matchingInvite.displayName || permUser.displayName,
          photoUrl: matchingInvite.photoUrl || permUser.photoUrl,
          role: permRole,
          branchId: nextBranch,
          isActive: permActive,
          permissions: nextPerms,
        });
      }
      setPermUser(null);
      showNotice(tr(language, 'ບັນທຶກສິດທິພະນັກງານສຳເລັດ!', 'Staff permissions saved!'));
    } catch {
      showNotice(tr(language, 'ບໍ່ສາມາດບັນທຶກສິດທິໄດ້', 'Failed to save permissions'));
    } finally {
      setSavingPerm(false);
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invEmail.trim() || !invName.trim()) return;
    const nextPerms =
      invRole === 'owner'
        ? getPermissionsForRole('owner')
        : sanitizePermissionsMap(invPermissions);
    await saveStaffInvite({
      email: invEmail.trim(),
      displayName: invName.trim(),
      photoUrl: invPhoto || undefined,
      role: invRole,
      branchId: invRole === 'owner' ? 'all' : invBranch,
      isActive: true,
      permissions: nextPerms,
    });
    setInviteOpen(false);
    showNotice(tr(language, 'ບັນທຶກຄຳເຊີນ & ສິດທິສຳເລັດ!', 'Invite & permissions saved!'));
  };

  const openEmployeeModal = (existing?: Employee) => {
    if (existing) {
      setEditingEmp(existing);
      setEmpName(existing.name);
      const match = POSITION_OPTIONS.find((p) => p.value !== '__other__' && p.value === existing.position);
      if (match) {
        setEmpPosSelect(match.value);
        setEmpPosCustom('');
      } else {
        setEmpPosSelect('__other__');
        setEmpPosCustom(existing.position);
      }
      setEmpPhone(existing.phone || '');
      setEmpBranch(existing.branchId || activeBranchId);
      setEmpSalary(existing.baseSalary);
      setEmpPhoto(existing.photoUrl || '');
      const resolvedRole: StaffRole = existing.role || 'cashier';
      setEmpAllowLogin(Boolean(existing.allowLogin && existing.email));
      setEmpEmail(existing.email || '');
      setEmpRole(resolvedRole);
      const emailLower = existing.email ? existing.email.trim().toLowerCase() : '';
      const linkedU = emailLower
        ? staffUsers.find((u) => u.email.trim().toLowerCase() === emailLower)
        : undefined;
      const linkedInv = emailLower
        ? staffInvites.find((inv) => inv.email.trim().toLowerCase() === emailLower)
        : undefined;
      const existingPerms = linkedU?.permissions || linkedInv?.permissions;
      setEmpPermissions(
        resolvedRole === 'owner'
          ? getPermissionsForRole('owner')
          : sanitizePermissionsMap(existingPerms || getPermissionsForRole(resolvedRole))
      );
      setEmpActive(existing.isActive);
    } else {
      setEditingEmp(null);
      setEmpName('');
      setEmpPosSelect('ບໍລິການ');
      setEmpPosCustom('');
      setEmpPhone('');
      setEmpBranch(activeBranchId);
      setEmpSalary(2500000);
      setEmpPhoto('');
      setEmpAllowLogin(false);
      setEmpEmail('');
      setEmpRole('cashier');
      setEmpPermissions(sanitizePermissionsMap(getPermissionsForRole('cashier')));
      setEmpActive(true);
    }
    setEmpOpen(true);
  };

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!empName.trim()) return;
    const finalPos = empPosSelect === '__other__' ? empPosCustom.trim() || 'ອື່ນໆ' : empPosSelect;
    await saveEmployee({
      id: editingEmp?.id,
      branchId: empBranch || activeBranchId,
      name: empName.trim(),
      position: finalPos,
      phone: empPhone.trim() || undefined,
      email: empEmail.trim() ? empEmail.trim().toLowerCase() : undefined,
      photoUrl: empPhoto || undefined,
      role: empAllowLogin ? empRole : undefined,
      allowLogin: empAllowLogin && Boolean(empEmail.trim()),
      permissions:
        empAllowLogin && empEmail.trim()
          ? empRole === 'owner'
            ? getPermissionsForRole('owner')
            : sanitizePermissionsMap(empPermissions)
          : undefined,
      baseSalary: empSalary,
      isActive: empActive,
    });
    setEmpOpen(false);
    showNotice(
      empAllowLogin && empEmail.includes('@')
        ? tr(language, 'ບັນທຶກພະນັກງານ & ອະນຸຍາດ Gmail ສຳເລັດ!', 'Employee saved & Gmail login granted!')
        : tr(language, 'ບັນທຶກຂໍ້ມູນພະນັກງານສຳເລັດ!', 'Employee saved!')
    );
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    if (confirmDelete.kind === 'user') {
      await deleteStaffUser(confirmDelete.item.uid);
    } else if (confirmDelete.kind === 'invite') {
      await deleteStaffInvite(confirmDelete.item.id);
    } else {
      await deleteEmployee(confirmDelete.item.id);
    }
    setConfirmDelete(null);
    showNotice(tr(language, 'ລົບຂໍ້ມູນສຳເລັດແລ້ວ', 'Deleted successfully'));
  };

  return (
    <div className="space-y-6">
      {notice && (
        <div className="bg-[#14532D] text-white px-4 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Hidden input for updating existing staff user photo */}
      <input
        ref={staffPhotoRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          const uid = photoTargetUid;
          e.target.value = '';
          if (file && uid) {
            void handlePhotoPick(file, async (dataUrl) => {
              await updateStaffUser(uid, { photoUrl: dataUrl });
              showNotice(tr(language, 'ອັບເດດຮູບໂປຣໄຟລ໌ສຳເລັດ!', 'Photo updated!'));
            });
          }
        }}
      />

      {/* Staff Login & RBAC Section */}
      <div className="bg-white border border-[#E5DFD3] rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Shield className="w-5 h-5 text-[#14532D]" />
            <div>
              <h2 className="text-base font-bold text-[#1A241E]">
                {tr(language, 'ທີມງານ & ສິດທິເຂົ້າລະບົບ (Google Login)', 'Staff Accounts & Role Access')}
              </h2>
              <p className="text-xs text-[#6B756D]">
                {tr(
                  language,
                  'ເພີ່ມ / ແກ້ໄຂ / ລົບ ອີເມວ Gmail ທີ່ໄດ້ຮັບອະນຸຍາດເຂົ້າລະບົບ ແລະ ກຳນົດສິດທິແຕ່ລະຄົນ.',
                  'Manage authorized Google emails, avatars, and role permissions.'
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-200 bg-amber-50 text-[#92400E] text-xs font-bold hover:bg-amber-100 cursor-pointer"
            >
              <QrCode className="w-4 h-4" />
              {tr(language, 'ແຊລິ້ງ / QR ມືຖື', 'Share Link / QR')}
            </button>
            {canManageAccess && (
              <button
                type="button"
                onClick={() => openInviteModal()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#114224] cursor-pointer"
              >
                <MailPlus className="w-4 h-4" />
                {tr(language, 'ເຊີນ Gmail ພະນັກງານ', 'Invite Staff')}
              </button>
            )}
          </div>
        </div>

        <div className="divide-y divide-[#F0EAE0]">
          {staffUsers.map((u, idx) => {
            const isSelf = u.uid === firebaseUser?.uid;
            const canEditPhoto = isOwner || isSelf;
            return (
              <div key={u.uid} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-mono-num text-[11px] font-bold text-[#6B756D] w-5 text-right shrink-0">
                    {idx + 1}.
                  </span>
                  <div className="relative group shrink-0">
                    <AvatarCircle name={u.displayName} photoUrl={u.photoUrl} />
                    {canEditPhoto && (
                      <button
                        type="button"
                        onClick={() => {
                          setPhotoTargetUid(u.uid);
                          staffPhotoRef.current?.click();
                        }}
                        title={tr(language, 'ປ່ຽນຮູບ', 'Change photo')}
                        className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-white border border-[#E5DFD3] flex items-center justify-center text-[#14532D] shadow-sm hover:bg-[#FAF7F2] cursor-pointer"
                      >
                        <Camera className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-[#1A241E] truncate flex items-center gap-1.5">
                      <span>{u.displayName}</span>
                      {isSelf && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#14532D]/10 text-[#14532D]">
                          {tr(language, 'ທ່ານ', 'You')}
                        </span>
                      )}
                    </div>
                      <div className="text-[#6B756D] truncate flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="truncate">{u.email}</span>
                        <span className="font-mono-num text-[10px] font-semibold text-[#14532D]">
                          {countEnabledModules(u.permissions, u.role)}/{MODULE_PERMISSION_SPECS.length}{' '}
                          {tr(language, 'ໜ້າ', 'modules')}
                        </span>
                        {isCustomPermissions(u.role, u.permissions) && (
                          <span className="text-[10px] font-bold px-1.5 py-0 rounded bg-amber-50 border border-amber-200 text-[#92400E]">
                            {tr(language, 'ກຳນົດເອງ', 'Custom')}
                          </span>
                        )}
                        {!u.isActive && (
                          <span className="text-[10px] font-bold px-1.5 py-0 rounded bg-red-50 border border-red-200 text-red-700">
                            {tr(language, 'ປິດໃຊ້ງານຊົ່ວຄາວ', 'Disabled')}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    {isOwner && !isSelf ? (
                      <>
                        <select
                          value={u.role}
                          onChange={(e) => {
                            const nextRole = e.target.value as StaffRole;
                            void updateStaffUser(u.uid, {
                              role: nextRole,
                              branchId: nextRole === 'owner' ? 'all' : u.branchId,
                              permissions: getPermissionsForRole(nextRole),
                            });
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] font-semibold"
                        >
                          {roleChoices.map((r) => (
                            <option key={r} value={r}>
                              {ROLE_LABELS[r][language]}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => openUserPermModal(u)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#14532D]/30 bg-emerald-50 text-[#14532D] font-bold hover:bg-emerald-100 cursor-pointer"
                          title={tr(language, 'ກຳນົດສິດລະອຽດແຕ່ລະໜ້າ', 'Customize module permissions')}
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5" />
                          {tr(language, 'ກຳນົດສິດ', 'Permissions')}
                        </button>
                      </>
                    ) : (
                      <span className="px-2.5 py-1 rounded-lg bg-[#FAF7F2] border border-[#E5DFD3] font-bold">
                        {ROLE_LABELS[u.role][language]}
                      </span>
                    )}

                    {isOwner && !isSelf && (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete({ kind: 'user', item: u })}
                        title={tr(language, 'ລົບບັນຊີອອກ', 'Remove user')}
                        className="p-1.5 rounded-lg border border-[#E5DFD3] text-red-600 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
            );
          })}

          {staffInvites.map((inv) => {
            const canDelInv = isOwner || (canManageAccess && inv.role !== 'owner');
            const alreadyJoined = staffUsers.some(
              (u) => u.email.trim().toLowerCase() === inv.email.trim().toLowerCase()
            );
            return (
              <div
                key={inv.id}
                className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs bg-[#FAF7F2]/70 px-2 rounded-lg"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-5 shrink-0" />
                  <AvatarCircle name={inv.displayName} photoUrl={inv.photoUrl} />
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-[#1A241E] truncate">{inv.displayName}</div>
                    <div className="text-[#6B756D] truncate flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="truncate">{inv.email}</span>
                      <span className="font-mono-num text-[10px] font-semibold text-[#14532D]">
                        {countEnabledModules(inv.permissions || getPermissionsForRole(inv.role), inv.role)}/
                        {MODULE_PERMISSION_SPECS.length} {tr(language, 'ໜ້າ', 'modules')}
                      </span>
                      {isCustomPermissions(inv.role, inv.permissions) && (
                        <span className="text-[10px] font-bold px-1.5 py-0 rounded bg-amber-50 border border-amber-200 text-[#92400E]">
                          {tr(language, 'ກຳນົດເອງ', 'Custom')}
                        </span>
                      )}
                      {alreadyJoined ? (
                        <span className="text-[#14532D] font-semibold">
                          · {tr(language, 'ເຂົ້າລະບົບແລ້ວ', 'Active')}
                        </span>
                      ) : (
                        <span className="text-[#B45309] font-semibold">
                          · {tr(language, 'ລໍຖ້າເຂົ້າລະບົບຄັ້ງທຳອິດ', 'Pending sign-in')}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                  <span className="px-2.5 py-1 rounded-lg border border-[#E5DFD3] bg-white font-semibold">
                    {ROLE_LABELS[inv.role][language]}
                  </span>
                  {canDelInv && (
                    <>
                      <button
                        type="button"
                        onClick={() => openInviteModal(inv)}
                        title={tr(language, 'ກຳນົດສິດທິ & ແກ້ໄຂຄຳເຊີນ', 'Edit invite & permissions')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#14532D]/30 bg-emerald-50 text-[#14532D] font-bold hover:bg-emerald-100 cursor-pointer"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                        {tr(language, 'ກຳນົດສິດ', 'Permissions')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete({ kind: 'invite', item: inv })}
                        title={tr(language, 'ລົບຄຳເຊີນ', 'Delete invite')}
                        className="p-1.5 rounded-lg border border-[#E5DFD3] bg-white text-red-600 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Employee Roster */}
      <div className="bg-white border border-[#E5DFD3] rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-[#B45309]" />
            <div>
              <h2 className="text-base font-bold text-[#1A241E]">
                {tr(language, 'ລາຍຊື່ພະນັກງານປະຈຳສາຂາ', 'Staff Roster')} ({employees.length})
              </h2>
            </div>
          </div>
          {canEditEmp && (
            <button
              type="button"
              onClick={() => openEmployeeModal()}
              className="px-3.5 py-2 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#114224] cursor-pointer"
            >
              + {tr(language, 'ເພີ່ມພະນັກງານ', 'Add Employee')}
            </button>
          )}
        </div>

        {employees.length === 0 ? (
          <p className="text-xs text-[#6B756D] py-6 text-center">
            {tr(language, 'ຍັງບໍ່ມີລາຍຊື່ພະນັກງານໃນສາຂານີ້', 'No employees added yet')}
          </p>
        ) : (
          <div className="divide-y divide-[#F0EAE0]">
            {employees.map((emp, idx) => {
              const linkedUser = emp.email
                ? staffUsers.find((u) => u.email.toLowerCase() === emp.email?.toLowerCase())
                : undefined;
              const avatarSrc = emp.photoUrl || linkedUser?.photoUrl;
              return (
                <div key={emp.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono-num text-[11px] font-bold text-[#6B756D] w-5 text-right shrink-0">
                      {idx + 1}.
                    </span>
                    <AvatarCircle name={emp.name} photoUrl={avatarSrc} />
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-[#1A241E] flex items-center gap-2 flex-wrap">
                        <span>{emp.name}</span>
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[#FAF7F2] border border-[#E5DFD3] text-[#3E4740]">
                          {emp.position}
                        </span>
                        {emp.allowLogin && emp.email && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-[#14532D] border border-emerald-200">
                            <Mail className="w-3 h-3" />
                            Gmail
                          </span>
                        )}
                      </div>
                      <div className="text-[#6B756D] mt-0.5 flex flex-wrap gap-x-2">
                        {emp.phone && <span className="font-mono-num">{emp.phone}</span>}
                        {emp.email && <span>{emp.email}</span>}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <div className="font-mono-num font-bold text-sm text-[#14532D] mr-1">
                      {formatMoney(emp.baseSalary, baseCurrency)}
                    </div>
                    {canManageAccess && emp.allowLogin && emp.email && (
                      <button
                        type="button"
                        onClick={() => {
                          if (linkedUser && isOwner && linkedUser.uid !== firebaseUser?.uid) {
                            openUserPermModal(linkedUser);
                            return;
                          }
                          const matchedInv = staffInvites.find(
                            (inv) => inv.email.toLowerCase() === emp.email?.toLowerCase()
                          );
                          if (matchedInv) {
                            openInviteModal(matchedInv);
                          } else {
                            openEmployeeModal(emp);
                          }
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-[#14532D]/30 bg-emerald-50 text-[#14532D] font-bold hover:bg-emerald-100 cursor-pointer"
                        title={tr(language, 'ກຳນົດສິດທິ', 'Permissions')}
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">{tr(language, 'ກຳນົດສິດ', 'Perms')}</span>
                      </button>
                    )}
                    {canEditEmp && (
                      <button
                        type="button"
                        onClick={() => openEmployeeModal(emp)}
                        className="p-1.5 rounded-lg border border-[#E5DFD3] text-[#14532D] hover:bg-[#FAF7F2] cursor-pointer"
                        title={tr(language, 'ແກ້ໄຂ', 'Edit')}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {canDeleteEmp && (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete({ kind: 'employee', item: emp })}
                        className="p-1.5 rounded-lg border border-[#E5DFD3] text-red-600 hover:bg-red-50 cursor-pointer"
                        title={tr(language, 'ລົບອອກ', 'Delete')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Invite Staff Modal */}
      <DraggableModal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        storageKey="employees_invite_modal"
        title={tr(language, 'ເຊີນພະນັກງານ & ກຳນົດສິດ (Gmail)', 'Invite Staff & Set Permissions')}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleInvite} className="space-y-3.5">
          <div className="flex items-center gap-4">
            <AvatarCircle name={invName || invEmail || '?'} photoUrl={invPhoto} size="lg" />
            <div className="space-y-1.5">
              <input
                ref={invFileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  void handlePhotoPick(f, setInvPhoto);
                }}
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={uploadingPhoto}
                  onClick={() => invFileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-semibold hover:bg-[#EFE9DD] cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {tr(language, 'ເລືອກຮູບພາບ', 'Browse Photo')}
                </button>
                {invPhoto && (
                  <button
                    type="button"
                    onClick={() => setInvPhoto('')}
                    className="p-1.5 rounded-lg border border-[#E5DFD3] text-red-600 hover:bg-red-50 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <p className="text-[11px] text-[#6B756D]">
                {tr(language, 'ຖ້າບໍ່ອັບໂຫຼດ ຈະໃຊ້ຮູບຈາກບັນຊີ Google ອັດຕະໂນມັດ', 'Defaults to Google avatar if empty')}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ອີເມວ Google (Gmail) *', 'Google Email *')}</label>
              <input
                type="email"
                required
                value={invEmail}
                onChange={(e) => setInvEmail(e.target.value)}
                placeholder="staff@gmail.com"
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ຊື່ສະແດງ *', 'Display Name *')}</label>
              <input
                required
                value={invName}
                onChange={(e) => setInvName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ຕຳແໜ່ງພື້ນຖານ (Template)', 'Base Role Preset')}</label>
              <select
                value={invRole}
                onChange={(e) => {
                  const nextRole = e.target.value as StaffRole;
                  setInvRole(nextRole);
                  setInvPermissions(sanitizePermissionsMap(getPermissionsForRole(nextRole)));
                }}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-xs bg-white"
              >
                {roleChoices.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r][language]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ສາຂາ', 'Branch')}</label>
              <select
                value={invRole === 'owner' ? 'all' : invBranch}
                disabled={invRole === 'owner'}
                onChange={(e) => setInvBranch(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-xs bg-white disabled:opacity-60"
              >
                <option value="all">{tr(language, 'ທຸກສາຂາ', 'All Branches')}</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {language === 'lo' ? b.nameLo : b.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <PermissionsMatrixEditor
            language={language}
            role={invRole}
            value={invPermissions}
            onChange={setInvPermissions}
            compact
          />

          <button
            type="submit"
            disabled={uploadingPhoto}
            className="w-full py-2.5 rounded-xl bg-[#14532D] text-white text-sm font-bold hover:bg-[#114224] cursor-pointer"
          >
            {tr(language, 'ບັນທຶກຄຳເຊີນ & ສິດທິ', 'Save Invite & Permissions')}
          </button>
        </form>
      </DraggableModal>

      {/* Per-User Granular Permissions Modal */}
      <DraggableModal
        open={Boolean(permUser)}
        onClose={() => setPermUser(null)}
        storageKey="employees_user_perms_modal"
        title={
          permUser
            ? tr(
                language,
                `ກຳນົດສິດທິ: ${permUser.displayName}`,
                `Permissions: ${permUser.displayName}`
              )
            : ''
        }
        maxWidthClass="max-w-2xl"
      >
        {permUser && (
          <form onSubmit={handleSaveUserPerms} className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3]">
              <div className="flex items-center gap-3 min-w-0">
                <AvatarCircle name={permUser.displayName} photoUrl={permUser.photoUrl} size="sm" />
                <div className="min-w-0">
                  <div className="font-bold text-sm text-[#1A241E] truncate">{permUser.displayName}</div>
                  <div className="text-[11px] text-[#6B756D] font-mono-num truncate">{permUser.email}</div>
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={permActive}
                  onChange={(e) => setPermActive(e.target.checked)}
                  className="w-4 h-4 accent-[#14532D]"
                />
                <span className={permActive ? 'text-[#14532D]' : 'text-red-700'}>
                  {permActive
                    ? tr(language, 'ເປີດໃຊ້ງານບັນຊີ (Active)', 'Account Active')
                    : tr(language, 'ປິດໃຊ້ງານຊົ່ວຄາວ (Disabled)', 'Account Disabled')}
                </span>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">
                  {tr(language, 'ຕຳແໜ່ງພື້ນຖານ (ປ່ຽນເພື່ອໂຫຼດຄ່າເລີ່ມຕົ້ນ)', 'Base Role Preset')}
                </label>
                <select
                  value={permRole}
                  onChange={(e) => {
                    const nextRole = e.target.value as StaffRole;
                    setPermRole(nextRole);
                    setPermMap(sanitizePermissionsMap(getPermissionsForRole(nextRole)));
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-xs bg-white font-semibold"
                >
                  {roleChoices.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r][language]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  {tr(language, 'ສາຂາທີ່ເຂົ້າເຖິງໄດ້', 'Allowed Branch')}
                </label>
                <select
                  value={permRole === 'owner' ? 'all' : permBranch}
                  disabled={permRole === 'owner'}
                  onChange={(e) => setPermBranch(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-xs bg-white disabled:opacity-60"
                >
                  <option value="all">{tr(language, 'ທຸກສາຂາ', 'All Branches')}</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {language === 'lo' ? b.nameLo : b.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <PermissionsMatrixEditor
              language={language}
              role={permRole}
              value={permMap}
              onChange={setPermMap}
            />

            <p className="text-[11px] text-[#5C665E]">
              {tr(
                language,
                'ສິດທີ່ບັນທຶກຈະມີຜົນທັນທີແບບ Real-time ໂດຍບໍ່ຕ້ອງໃຫ້ພະນັກງານອອກແລ້ວເຂົ້າລະບົບໃໝ່.',
                'Permission changes apply immediately in real time (no sign-out required).'
              )}
            </p>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPermUser(null)}
                className="px-4 py-2 rounded-xl border border-[#E5DFD3] bg-white text-xs font-bold text-[#3E4740] hover:bg-[#FAF7F2] cursor-pointer"
              >
                {tr(language, 'ຍົກເລີກ', 'Cancel')}
              </button>
              <button
                type="submit"
                disabled={savingPerm}
                className="px-5 py-2 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#114224] disabled:opacity-60 cursor-pointer"
              >
                {savingPerm
                  ? tr(language, 'ກຳລັງບັນທຶກ...', 'Saving...')
                  : tr(language, 'ບັນທຶກສິດທິ', 'Save Permissions')}
              </button>
            </div>
          </form>
        )}
      </DraggableModal>

      {/* Add / Edit Employee Modal */}
      <DraggableModal
        open={empOpen}
        onClose={() => setEmpOpen(false)}
        storageKey="employees_roster_modal"
        title={
          editingEmp
            ? tr(language, 'ແກ້ໄຂຂໍ້ມູນພະນັກງານ', 'Edit Employee')
            : tr(language, 'ເພີ່ມພະນັກງານ', 'Add Employee')
        }
        maxWidthClass={empAllowLogin ? 'max-w-2xl' : 'max-w-lg'}
      >
        <form onSubmit={handleSaveEmployee} className="space-y-3.5">
          {/* File browser photo picker */}
          <div className="flex items-center gap-4">
            <AvatarCircle name={empName || '?'} photoUrl={empPhoto} size="lg" />
            <div className="space-y-1.5">
              <input
                ref={empFileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  void handlePhotoPick(f, setEmpPhoto);
                }}
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={uploadingPhoto}
                  onClick={() => empFileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-semibold hover:bg-[#EFE9DD] cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {uploadingPhoto
                    ? tr(language, 'ກຳລັງຍໍ້ຮູບ...', 'Compressing...')
                    : tr(language, 'ເລືອກຮູບພະນັກງານ', 'Browse Photo')}
                </button>
                {empPhoto && (
                  <button
                    type="button"
                    onClick={() => setEmpPhoto('')}
                    className="p-1.5 rounded-lg border border-[#E5DFD3] text-red-600 hover:bg-red-50 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <p className="text-[11px] text-[#6B756D]">
                {tr(language, 'ເລືອກຮູບຈາກເຄື່ອງ (ບີບອັດອັດຕະໂນມັດ)', 'Choose image file from device')}
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">{tr(language, 'ຊື່ ແລະ ນາມສະກຸນ *', 'Full Name *')}</label>
            <input
              required
              value={empName}
              onChange={(e) => setEmpName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ຕຳແໜ່ງ *', 'Position *')}</label>
              <select
                value={empPosSelect}
                onChange={(e) => {
                  const val = e.target.value;
                  setEmpPosSelect(val);
                  const found = POSITION_OPTIONS.find((p) => p.value === val);
                  if (found) {
                    const nextRole =
                      found.suggestedRole === 'owner' && !isOwner ? 'manager' : found.suggestedRole;
                    setEmpRole(nextRole);
                  }
                }}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm bg-white"
              >
                {POSITION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {language === 'lo' ? opt.lo : opt.en}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ເບີໂທ', 'Phone')}</label>
              <input
                value={empPhone}
                onChange={(e) => setEmpPhone(e.target.value)}
                placeholder="020 ..."
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm font-mono-num"
              />
            </div>
          </div>

          {empPosSelect === '__other__' && (
            <div>
              <label className="block text-xs font-semibold mb-1">
                {tr(language, 'ລະບຸຕຳແໜ່ງອື່ນໆ *', 'Specify Custom Position *')}
              </label>
              <input
                required
                value={empPosCustom}
                onChange={(e) => setEmpPosCustom(e.target.value)}
                placeholder={tr(language, 'ຕົວຢ່າງ: ພະນັກງານຈັດສົ່ງ / ແມ່ບ້ານ', 'e.g. Delivery rider')}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ເງິນເດືອນພື້ນຖານ', 'Base Salary')}</label>
              <FormattedNumberInput
                value={empSalary}
                onChange={setEmpSalary}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">{tr(language, 'ສາຂາ', 'Branch')}</label>
              <select
                value={empBranch}
                onChange={(e) => setEmpBranch(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DFD3] text-sm bg-white"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {language === 'lo' ? b.nameLo : b.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Gmail Login Permission */}
          {canManageAccess && (
            <div className="p-3.5 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3] space-y-3">
              <label className="flex items-center gap-2 text-xs font-bold text-[#14532D] cursor-pointer">
                <input
                  type="checkbox"
                  checked={empAllowLogin}
                  onChange={(e) => setEmpAllowLogin(e.target.checked)}
                />
                {tr(language, 'ອະນຸຍາດໃຊ້ Gmail ເຂົ້າລະບົບແອັບນີ້', 'Allow Gmail sign-in to this app')}
              </label>
              {empAllowLogin && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">Gmail *</label>
                      <input
                        type="email"
                        required={empAllowLogin}
                        value={empEmail}
                        onChange={(e) => setEmpEmail(e.target.value)}
                        placeholder="name@gmail.com"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] bg-white text-xs font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold mb-1">
                        {tr(language, 'ສິດທິໃນລະບົບ (Template)', 'App Role Preset')}
                      </label>
                      <select
                        value={empRole}
                        onChange={(e) => {
                          const nextRole = e.target.value as StaffRole;
                          setEmpRole(nextRole);
                          setEmpPermissions(sanitizePermissionsMap(getPermissionsForRole(nextRole)));
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] bg-white text-xs"
                      >
                        {roleChoices.map((r) => (
                          <option key={r} value={r}>
                            {ROLE_LABELS[r][language]}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <PermissionsMatrixEditor
                    language={language}
                    role={empRole}
                    value={empPermissions}
                    onChange={setEmpPermissions}
                    compact
                  />
                </div>
              )}
            </div>
          )}

          <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={empActive}
              onChange={(e) => setEmpActive(e.target.checked)}
            />
            {tr(language, 'ກຳລັງເຮັດວຽກຢູ່ (Active)', 'Currently Active')}
          </label>

          <button
            type="submit"
            disabled={uploadingPhoto}
            className="w-full py-2.5 rounded-xl bg-[#14532D] text-white text-sm font-bold hover:bg-[#114224] cursor-pointer"
          >
            {tr(language, 'ບັນທຶກຂໍ້ມູນພະນັກງານ', 'Save Employee')}
          </button>
        </form>
      </DraggableModal>

      <ConfirmModal
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={() => void handleConfirmDelete()}
        title={tr(language, 'ຢືນຢັນການລົບ?', 'Confirm Delete?')}
        message={
          confirmDelete?.kind === 'user'
            ? tr(
                language,
                `ຕ້ອງການລົບສິດທິບັນຊີ "${confirmDelete.item.displayName}" (${confirmDelete.item.email}) ອອກຈາກລະບົບຫຼືບໍ່?`,
                `Remove staff account "${confirmDelete.item.displayName}"?`
              )
            : confirmDelete?.kind === 'invite'
              ? tr(
                  language,
                  `ຕ້ອງການລົບຄຳເຊີນ "${confirmDelete.item.email}" ຫຼືບໍ່?`,
                  `Delete invite for "${confirmDelete.item.email}"?`
                )
              : confirmDelete?.kind === 'employee'
                ? tr(
                    language,
                    `ຕ້ອງການລົບພະນັກງານ "${confirmDelete.item.name}" ອອກຈາກລາຍຊື່ຫຼືບໍ່?`,
                    `Delete employee "${confirmDelete.item.name}"?`
                  )
                : ''
        }
        danger
      />

      <ShareLinkModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        initialTab="owner_staff"
      />
    </div>
  );
};
