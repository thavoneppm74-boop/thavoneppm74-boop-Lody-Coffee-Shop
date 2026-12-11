export type MemberTitle = 'ທ້າວ' | 'ນາງ' | 'Mr' | 'Ms';
export type MemberGender = 'male' | 'female' | 'unknown';

export const MEMBER_TITLE_OPTIONS: MemberTitle[] = ['ທ້າວ', 'ນາງ', 'Mr', 'Ms'];

const TITLE_PATTERNS: Array<{ regex: RegExp; prefix: MemberTitle; gender: MemberGender }> = [
  { regex: /^ທ້າວ\.?\s*/i, prefix: 'ທ້າວ', gender: 'male' },
  { regex: /^ທ\.?\s+/i, prefix: 'ທ້າວ', gender: 'male' },
  { regex: /^ນາງ\.?\s*/i, prefix: 'ນາງ', gender: 'female' },
  { regex: /^ນ\.?\s+/i, prefix: 'ນາງ', gender: 'female' },
  { regex: /^Mr\.?\s+/i, prefix: 'Mr', gender: 'male' },
  { regex: /^Mrs\.?\s+/i, prefix: 'Ms', gender: 'female' },
  { regex: /^Ms\.?\s+/i, prefix: 'Ms', gender: 'female' },
  { regex: /^Miss\s+/i, prefix: 'Ms', gender: 'female' },
];

export function parseMemberName(raw?: string | null): {
  prefix: string;
  coreName: string;
  gender: MemberGender;
  fullName: string;
} {
  const fullName = String(raw || '').trim().replace(/\s+/g, ' ');
  if (!fullName) {
    return { prefix: '', coreName: '', gender: 'unknown', fullName: '' };
  }
  for (const p of TITLE_PATTERNS) {
    if (p.regex.test(fullName)) {
      const coreName = fullName.replace(p.regex, '').trim();
      return {
        prefix: p.prefix,
        coreName,
        gender: p.gender,
        fullName: coreName ? `${p.prefix} ${coreName}` : p.prefix,
      };
    }
  }
  return { prefix: '', coreName: fullName, gender: 'unknown', fullName };
}

export function stripHonorificPrefix(rawName: string): string {
  return parseMemberName(rawName).coreName;
}

export function applyMemberTitle(rawName: string, title: MemberTitle): string {
  const core = stripHonorificPrefix(rawName);
  return core ? `${title} ${core}` : title;
}

export function normalizeMemberFullName(rawName: string): string {
  const parsed = parseMemberName(rawName);
  return parsed.fullName;
}

export function hasMemberGenderTitle(rawName: string): boolean {
  return parseMemberName(rawName).gender !== 'unknown';
}

export function isGenderCompatible(a: MemberGender, b: MemberGender): boolean {
  if (a === 'unknown' || b === 'unknown') return true;
  return a === b;
}

export function getMemberTitleBadgeClass(gender: MemberGender): string {
  if (gender === 'female') {
    return 'bg-rose-50 text-rose-700 border-rose-200';
  }
  if (gender === 'male') {
    return 'bg-sky-50 text-sky-700 border-sky-200';
  }
  return 'bg-[#FAF7F2] text-[#6B756D] border-[#E5DFD3]';
}
