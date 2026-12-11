import React from 'react';
import { CheckSquare, RotateCcw } from 'lucide-react';
import {
  LanguageCode,
  ModuleKey,
  PermissionAction,
  PermissionsMap,
  StaffRole,
} from '../types/cafe';
import { tr } from '../constants/i18n';
import { getPermissionsForRole } from '../utils/cafeMath';

export interface ModulePermissionSpec {
  key: ModuleKey;
  lo: string;
  en: string;
  actions: PermissionAction[];
}

export const ALL_ACTION_KEYS: PermissionAction[] = ['view', 'create', 'edit', 'delete', 'export'];

export const MODULE_PERMISSION_SPECS: ModulePermissionSpec[] = [
  { key: 'dashboard', lo: 'ພາບລວມ & ລາຍງານ', en: 'Dashboard & Reports', actions: ALL_ACTION_KEYS },
  { key: 'pos', lo: 'ຂາຍໜ້າຮ້ານ (POS)', en: 'POS & Cashier', actions: ALL_ACTION_KEYS },
  { key: 'tables', lo: 'ໂຕະ & ຈອງໂຕະ', en: 'Tables & Booking', actions: ALL_ACTION_KEYS },
  { key: 'kds', lo: 'ຈໍຄົວ / ບາ (KDS)', en: 'Kitchen / Bar (KDS)', actions: ALL_ACTION_KEYS },
  { key: 'online_orders', lo: 'ອໍເດີ້ອອນລາຍ', en: 'Online Orders', actions: ALL_ACTION_KEYS },
  { key: 'menu', lo: 'ຈັດການເມນູ', en: 'Menu Management', actions: ALL_ACTION_KEYS },
  { key: 'recipes', lo: 'ຄູ່ມືສູດ & ຕົ້ນທຶນ', en: 'Recipes & Costing', actions: ALL_ACTION_KEYS },
  { key: 'inventory', lo: 'ສາງວັດຖຸດິບ', en: 'Inventory & Stock', actions: ALL_ACTION_KEYS },
  { key: 'members', lo: 'ສະມາຊິກ & ສະສົມແຕ້ມ', en: 'Members & Loyalty', actions: ALL_ACTION_KEYS },
  { key: 'finance', lo: 'ການເງິນ / ລາຍຈ່າຍ / ກະເງິນ', en: 'Finance & Shifts', actions: ALL_ACTION_KEYS },
  { key: 'employees', lo: 'ພະນັກງານ', en: 'Staff Roster', actions: ALL_ACTION_KEYS },
  { key: 'settings', lo: 'ຕັ້ງຄ່າຮ້ານ & ສິດທິ', en: 'Settings & Access', actions: ALL_ACTION_KEYS },
];

const ALL_ACTIONS: Array<{ key: PermissionAction; lo: string; en: string }> = [
  { key: 'view', lo: 'ເບິ່ງ', en: 'View' },
  { key: 'create', lo: 'ເພີ່ມ', en: 'Add' },
  { key: 'edit', lo: 'ແກ້ໄຂ', en: 'Edit' },
  { key: 'delete', lo: 'ລົບ', en: 'Delete' },
  { key: 'export', lo: 'ສົ່ງອອກ', en: 'Export' },
];

export function sanitizePermissionsMap(raw?: PermissionsMap | null): PermissionsMap {
  const out: PermissionsMap = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const spec of MODULE_PERMISSION_SPECS) {
    const mod = raw[spec.key];
    if (!mod || typeof mod !== 'object') continue;
    const cleanedMod: Partial<Record<PermissionAction, boolean>> = {};
    for (const act of ALL_ACTION_KEYS) {
      if (mod[act] === true) {
        cleanedMod[act] = true;
      }
    }
    if (Object.keys(cleanedMod).length > 0) {
      out[spec.key] = cleanedMod;
    }
  }
  return out;
}

export function countEnabledModules(perms?: PermissionsMap | null, role?: StaffRole): number {
  if (role === 'owner') return MODULE_PERMISSION_SPECS.length;
  if (!perms) return 0;
  return MODULE_PERMISSION_SPECS.filter((s) => Boolean(perms[s.key]?.view)).length;
}

export function isCustomPermissions(role: StaffRole, perms?: PermissionsMap | null): boolean {
  if (role === 'owner') return false;
  const baseline = sanitizePermissionsMap(getPermissionsForRole(role));
  const current = sanitizePermissionsMap(perms);
  for (const spec of MODULE_PERMISSION_SPECS) {
    for (const act of ALL_ACTION_KEYS) {
      const a = Boolean(baseline[spec.key]?.[act]);
      const b = Boolean(current[spec.key]?.[act]);
      if (a !== b) return true;
    }
  }
  return false;
}

interface Props {
  language: LanguageCode;
  role: StaffRole;
  value: PermissionsMap;
  onChange: (next: PermissionsMap) => void;
  compact?: boolean;
}

export const PermissionsMatrixEditor: React.FC<Props> = ({
  language,
  role,
  value,
  onChange,
  compact = false,
}) => {
  const isOwnerRole = role === 'owner';
  const normalized = isOwnerRole ? getPermissionsForRole('owner') : value || {};
  const enabledCount = countEnabledModules(normalized, role);
  const customized = isCustomPermissions(role, value);

  const toggleAction = (modKey: ModuleKey, action: PermissionAction) => {
    if (isOwnerRole) return;
    const next: PermissionsMap = {};
    for (const spec of MODULE_PERMISSION_SPECS) {
      const cur = value?.[spec.key];
      if (cur) next[spec.key] = { ...cur };
    }
    const mod = { ...(next[modKey] || {}) };
    const nextVal = !Boolean(mod[action]);

    if (action === 'view' && !nextVal) {
      delete next[modKey];
    } else {
      if (nextVal) {
        mod[action] = true;
        if (action !== 'view') mod.view = true;
      } else {
        delete mod[action];
      }
      if (Object.keys(mod).length === 0) {
        delete next[modKey];
      } else {
        next[modKey] = mod;
      }
    }
    onChange(sanitizePermissionsMap(next));
  };

  const toggleEntireRow = (spec: ModulePermissionSpec) => {
    if (isOwnerRole) return;
    const allChecked = ALL_ACTION_KEYS.every((a) => Boolean(value?.[spec.key]?.[a]));
    const next: PermissionsMap = { ...sanitizePermissionsMap(value) };
    if (allChecked) {
      delete next[spec.key];
    } else {
      const full: Partial<Record<PermissionAction, boolean>> = {};
      for (const a of ALL_ACTION_KEYS) full[a] = true;
      next[spec.key] = full;
    }
    onChange(next);
  };

  const toggleEntireColumn = (action: PermissionAction) => {
    if (isOwnerRole) return;
    const allChecked = MODULE_PERMISSION_SPECS.every((s) => Boolean(value?.[s.key]?.[action]));
    const next: PermissionsMap = {};
    for (const spec of MODULE_PERMISSION_SPECS) {
      const mod = { ...(value?.[spec.key] || {}) };
      if (action === 'view') {
        if (allChecked) {
          continue;
        }
        mod.view = true;
      } else {
        if (allChecked) {
          delete mod[action];
        } else {
          mod[action] = true;
          mod.view = true;
        }
      }
      if (Object.keys(mod).length > 0) {
        next[spec.key] = mod;
      }
    }
    onChange(sanitizePermissionsMap(next));
  };

  const selectAllActions = () => {
    if (isOwnerRole) return;
    const next: PermissionsMap = {};
    for (const spec of MODULE_PERMISSION_SPECS) {
      const full: Partial<Record<PermissionAction, boolean>> = {};
      for (const a of ALL_ACTION_KEYS) full[a] = true;
      next[spec.key] = full;
    }
    onChange(next);
  };

  const setViewOnlyAll = () => {
    if (isOwnerRole) return;
    const next: PermissionsMap = {};
    for (const spec of MODULE_PERMISSION_SPECS) {
      next[spec.key] = { view: true };
    }
    onChange(next);
  };

  const resetToRolePreset = () => {
    onChange(sanitizePermissionsMap(getPermissionsForRole(role)));
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs">
          <span className="font-bold text-[#1A241E]">
            {tr(language, 'ກຳນົດສິດແຕ່ລະໜ້າ', 'Module Permissions')}
          </span>
          <span className="font-mono-num text-[11px] font-semibold px-1.5 py-0.5 rounded bg-[#FAF7F2] border border-[#E5DFD3] text-[#3E4740]">
            {enabledCount}/{MODULE_PERMISSION_SPECS.length}
          </span>
          {customized && (
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-[#92400E]">
              {tr(language, 'ກຳນົດເອງ', 'Custom')}
            </span>
          )}
        </div>

        {!isOwnerRole && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <button
              type="button"
              onClick={selectAllActions}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#14532D]/30 bg-emerald-50 hover:bg-emerald-100 text-[#14532D] font-semibold cursor-pointer"
            >
              <CheckSquare className="w-3 h-3" />
              {tr(language, 'ເລືອກທັງໝົດ', 'Select all')}
            </button>
            <button
              type="button"
              onClick={setViewOnlyAll}
              className="px-2 py-1 rounded-lg border border-[#E5DFD3] bg-white hover:bg-[#FAF7F2] text-[#14532D] font-semibold cursor-pointer"
            >
              {tr(language, 'ເບິ່ງໄດ້ທຸກໜ້າ', 'View all')}
            </button>
            <button
              type="button"
              onClick={resetToRolePreset}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] hover:bg-[#EFE9DD] text-[#3E4740] font-semibold cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              {tr(language, 'ຄ່າເລີ່ມຕົ້ນ', 'Role default')}
            </button>
            <button
              type="button"
              onClick={() => onChange({})}
              className="px-2 py-1 rounded-lg border border-[#E5DFD3] bg-white hover:bg-red-50 text-red-700 font-semibold cursor-pointer"
            >
              {tr(language, 'ລ້າງທັງໝົດ', 'Clear')}
            </button>
          </div>
        )}
      </div>

      {isOwnerRole && (
        <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-[#14532D]">
          {tr(
            language,
            'ຕຳແໜ່ງ “ເຈົ້າຂອງຮ້ານ” ມີສິດເຕັມທຸກໜ້າໂດຍອັດຕະໂນມັດ. ຫາກຕ້ອງການຈຳກັດສິດ ໃຫ້ປ່ຽນຕຳແໜ່ງເປັນ ຜູ້ຈັດການ ຫຼື ຕຳແໜ່ງອື່ນກ່ອນ.',
            'Owners always have full access to all modules. Switch the role (e.g. Manager / Cashier) to restrict specific actions.'
          )}
        </div>
      )}

      {!isOwnerRole && (
        <p className="text-[11px] text-[#6B756D]">
          {tr(
            language,
            'ກົດໝາຍຕິກໄດ້ທຸກຊ່ອງ, ກົດຊື່ໜ້າເພື່ອເລືອກທັງແຖວ ຫຼື ກົດຫົວຂໍ້ຖັນ (ເບິ່ງ/ເພີ່ມ/ແກ້ໄຂ/ລົບ/ສົ່ງອອກ) ເພື່ອເລືອກທັງຖັນ. ຖ້າເອົາ "ເບິ່ງ" ອອກ ໜ້ານັ້ນຈະຖືກເຊື່ອງ.',
            'Tick any box, click a module name to toggle the full row, or click a column header to toggle the full column. Unchecking "View" hides the tab.'
          )}
        </p>
      )}

      <div
        className={`border border-[#E5DFD3] rounded-xl overflow-x-auto bg-white ${
          compact ? 'max-h-64 overflow-y-auto' : 'max-h-[54vh] overflow-y-auto'
        }`}
      >
        <table className="w-full text-left border-collapse text-xs min-w-[460px]">
          <thead className="bg-[#FAF7F2] sticky top-0 z-10 border-b border-[#E5DFD3]">
            <tr>
              <th className="py-2 px-3 font-bold text-[#3E4740]">
                {tr(language, 'ໜ້າ / ຟັງຊັນ', 'Module')}
              </th>
              {ALL_ACTIONS.map((act) => {
                const colAll =
                  isOwnerRole ||
                  MODULE_PERMISSION_SPECS.every((s) => Boolean(value?.[s.key]?.[act.key]));
                const colSome =
                  !colAll &&
                  MODULE_PERMISSION_SPECS.some((s) => Boolean(value?.[s.key]?.[act.key]));
                return (
                  <th key={act.key} className="py-2 px-1.5 text-center whitespace-nowrap">
                    <button
                      type="button"
                      disabled={isOwnerRole}
                      onClick={() => toggleEntireColumn(act.key)}
                      title={tr(
                        language,
                        `ກົດເພື່ອເລືອກ/ຍົກເລີກ "${act.lo}" ທັງໝົດ`,
                        `Click to toggle "${act.en}" for all modules`
                      )}
                      className={`inline-flex flex-col items-center gap-0.5 px-1.5 py-0.5 rounded font-bold transition ${
                        isOwnerRole
                          ? 'cursor-default text-[#3E4740]'
                          : colAll
                            ? 'cursor-pointer text-[#14532D] bg-emerald-50 hover:bg-emerald-100'
                            : colSome
                              ? 'cursor-pointer text-[#92400E] hover:bg-[#EFE9DD]'
                              : 'cursor-pointer text-[#3E4740] hover:bg-[#EFE9DD]'
                      }`}
                    >
                      <span>{language === 'lo' ? act.lo : act.en}</span>
                      {!isOwnerRole && (
                        <span className="text-[9px] font-mono-num font-semibold opacity-75">
                          {MODULE_PERMISSION_SPECS.filter((s) => Boolean(value?.[s.key]?.[act.key])).length}/
                          {MODULE_PERMISSION_SPECS.length}
                        </span>
                      )}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F0EAE0]">
            {MODULE_PERMISSION_SPECS.map((spec) => {
              const modPerms = normalized[spec.key];
              const hasView = isOwnerRole || Boolean(modPerms?.view);
              const rowAll =
                isOwnerRole || ALL_ACTION_KEYS.every((a) => Boolean(modPerms?.[a]));
              return (
                <tr
                  key={spec.key}
                  className={`transition ${hasView ? 'bg-white' : 'bg-[#FAF7F2]/50 text-[#6B756D]'}`}
                >
                  <td className="py-2 px-3">
                    <button
                      type="button"
                      disabled={isOwnerRole}
                      onClick={() => toggleEntireRow(spec)}
                      className={`inline-flex items-center gap-2 text-left font-semibold leading-tight ${
                        isOwnerRole
                          ? 'cursor-default text-[#1A241E]'
                          : 'cursor-pointer hover:text-[#14532D]'
                      } ${hasView ? 'text-[#1A241E]' : 'text-[#6B756D]'}`}
                      title={tr(language, 'ກົດເພື່ອເລືອກ/ຍົກເລີກທັງແຖວ', 'Click to toggle entire row')}
                    >
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          rowAll
                            ? 'bg-[#14532D]'
                            : hasView
                              ? 'bg-[#B45309]'
                              : 'bg-[#D5CEC2]'
                        }`}
                      />
                      <span>{language === 'lo' ? spec.lo : spec.en}</span>
                    </button>
                  </td>
                  {ALL_ACTIONS.map((act) => {
                    const checked = isOwnerRole ? true : Boolean(modPerms?.[act.key]);
                    return (
                      <td key={act.key} className="py-1.5 px-1.5 text-center">
                        <label
                          className={`inline-flex items-center justify-center w-7 h-7 rounded-lg transition ${
                            isOwnerRole
                              ? 'cursor-not-allowed'
                              : checked
                                ? 'bg-emerald-50 hover:bg-emerald-100 cursor-pointer'
                                : 'hover:bg-[#FAF7F2] cursor-pointer'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={isOwnerRole}
                            onChange={() => toggleAction(spec.key, act.key)}
                            aria-label={`${spec.en} ${act.en}`}
                            className="w-4 h-4 accent-[#14532D] cursor-pointer disabled:cursor-not-allowed"
                          />
                        </label>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
