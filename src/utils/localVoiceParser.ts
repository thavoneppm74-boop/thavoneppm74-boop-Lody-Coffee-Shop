import { DiningTable, Order, Product } from '../types/cafe';

export interface LocalVoiceParseResult {
  replyLo: string;
  toolCalls: Array<{ name: string; args: Record<string, unknown> }>;
  followupPrompt?: boolean;
}

const RESTRICTED_PATTERNS = [
  'ຕັ້ງຄ່າລະບົບ',
  'ຕັ້ງຄ່າ',
  'settings',
  'setting',
  'system code',
  'source code',
  'ໂຄ້ດລະບົບ',
  'ປັບປຸງລະບົບ',
  'ແກ້ໄຂລະບົບ',
  'ກ່ຽວກັບລະບົບ',
  'ລະຫັດລັບ',
  'ລະຫັດຜ່ານ',
  'password',
  'passcode',
  'secret',
  'api key',
  'apikey',
  'firebase',
  'manager pin',
  'pin ຜູ້ຈັດການ',
  'ສຳຮອງຂໍ້ມູນ',
  'backup',
  'restore',
  'audit log',
  'ປະຫວັດລະບົບ',
  'ตั้งค่า',
  'รหัสผ่าน',
  'ซอร์สโค้ด',
];

export function isRestrictedSecurityIntent(text: string): boolean {
  const s = text.toLowerCase().trim();
  if (!s) return false;
  return RESTRICTED_PATTERNS.some((kw) => s.includes(kw));
}

/**
 * Normalizes both Lao speech transcripts and Thai-script fallback transcripts
 * (which desktop Chrome/Edge produces when `th-TH` SpeechRecognition hears Lao speech)
 * into clean standardized Lao keywords & digits.
 */
export function normalizeSpokenTranscript(raw: string): string {
  let s = String(raw || '').trim();
  if (!s) return '';

  // Thai digits -> Arabic digits
  const thaiDigits = '๐๑๒๓๔๕๖๗๘๙';
  for (let i = 0; i < thaiDigits.length; i++) {
    s = s.replaceAll(thaiDigits[i], String(i));
  }

  const replacements: Array<[RegExp, string]> = [
    [/เช็คบิล|คิดเงิน|เก็บเงิน|รวมเงิน/gi, 'ໄລ່ເງິນ'],
    [/ซื้อกลับบ้าน|สั่งกลับบ้าน|กลับบ้าน/gi, 'ຊື້ກັບບ້ານ'],
    [/โต๊ะ|โตะ/gi, 'ໂຕະ'],
    [/เท่าไหร่|เท่าใด|กี่บาท|กี่กีบ|จักกีบ/gi, 'ເທົ່າໃດ'],
    [/สบายดี|สะบายดี|สวัสดี/gi, 'ສະບາຍດີ'],
    [/ได้ยินไหม|ได้ยินมั้ย|ได้ยินบ่|ได้ยินปะ/gi, 'ໄດ້ຍິນບໍ'],
    [/ทดสอบ/gi, 'ທົດສອບ'],
    [/ขอบคุณ|ขอบใจ/gi, 'ຂອບໃຈ'],
    [/เคาน์เตอร์|เคาเตอร์/gi, 'ເຄົາເຕີ້'],
    [/คนหล่อ/gi, 'ຄົນຫຼໍ່'],
    [/คนงาม/gi, 'ຄົນງາມ'],
    [/ขายได้|ยอดขาย|รายรับ|สรุปยอด/gi, 'ມື້ນີ້ຂາຍໄດ້'],
    [/มีเมนูอะไรบ้าง|มีอะไรบ้าง|มีหยังแด่|ขายอะไรบ้าง|มีเมนูหยังแด่/gi, 'ມີເມນູຫຍັງແດ່'],
    [/โต๊ะไหนว่าง|มีโต๊ะว่างไหม|มีโต๊ะว่างบ่|โต๊ะว่าง/gi, 'ໂຕະໃດວ່າງ'],
    [/บิลค้าง|ออเดอร์ค้าง|โต๊ะไหนยังไม่จ่าย/gi, 'ມີບິນຄ້າງບໍ'],
    [/พักผ่อน|เงียบก่อน|ไปพัก/gi, 'ພັກຜ່ອນ'],
    [/จ่ายสดเลย|รับเงินสดแล้ว|รับเงินแล้ว|จ่ายแล้ว/gi, 'ຈ່າຍສົດເລີຍ'],
    [/จ่ายสด/gi, 'ຈ່າຍສົດ'],
    [/สแกนจ่าย|โอนจ่าย/gi, 'ສະແກນຈ່າຍ'],
    [/ส่งครัว/gi, 'ສົ່ງຄົວ'],
    [/เฝอ|เฟอ/gi, 'ເຝີ'],
    [/กาแฟ/gi, 'ກາເຟ'],
    [/อเมริกาโน่/gi, 'ອາເມຣິກາໂນ່'],
    [/ลาเต้/gi, 'ລາເຕ້'],
    [/คาปูชิโน่/gi, 'ຄາປູຊິໂນ່'],
    [/เอสเปรสโซ่/gi, 'ເອສເປຣສໂຊ່'],
    [/มัทฉะ|ชาเขียว/gi, 'ຊາຂຽວ'],
    [/ชาไทย|ชานม/gi, 'ຊານົມ'],
    [/ข้าวผัด/gi, 'ເຂົ້າຜັດ'],
    [/ส้มตำ|ตำหมากหุ่ง/gi, 'ຕຳໝາກຫຸ່ງ'],
    [/ปิ้ง/gi, 'ປິ້ງ'],
    [/น้ำเปล่า|น้ำดื่ม/gi, 'ນ້ຳດື່ມ'],
    [/หนึ่ง/gi, '1'],
    [/สอง/gi, '2'],
    [/สาม/gi, '3'],
    [/สี่/gi, '4'],
    [/ห้า/gi, '5'],
    [/หก/gi, '6'],
    [/เจ็ด/gi, '7'],
    [/แปด/gi, '8'],
    [/เก้า/gi, '9'],
    [/สิบ/gi, '10'],
    [/ถ้วย/gi, 'ຖ້ວຍ'],
    [/แก้ว|จอก/gi, 'ຈອກ'],
    [/จาน/gi, 'ຈານ'],
    [/เล็ก|น้อย/gi, 'ນ້ອຍ'],
    [/กลาง/gi, 'ກາງ'],
    [/ใหญ่/gi, 'ໃຫຍ່'],
    [/และ|กับ/gi, ' ແລະ '],
    [/เอา|สั่ง/gi, ' ເອົາ '],
    [/เมนู/gi, 'ເມນູ'],
    [/หน้าหลัก/gi, 'ໜ້າຫຼັກ'],
    [/หน้าขาย/gi, 'ໜ້າຂາຍ'],
    [/จอครัว/gi, 'ຈໍຄົວ'],
    [/จอลูกค้า|จอที่ 2/gi, 'ຈໍລູກຄ້າ'],
    [/เปิด/gi, 'ເປີດ'],
    [/โอเค|เคเลย|ได้เลย|ดีมาก|เข้าใจแล้ว/gi, 'ໂອເຄ'],
  ];

  for (const [pattern, target] of replacements) {
    s = s.replace(pattern, target);
  }
  return s.replace(/\s+/g, ' ').trim();
}

/**
 * Simple phonetic transliteration from Lao script to consonant/vowel skeleton
 * so Thai SpeechRecognition outputs can still match custom Lao product names.
 */
function toPhoneticSkeleton(input: string): string {
  return String(input || '')
    .toLowerCase()
    .replace(/[\u0EC8-\u0ECC\u0E48-\u0E4E\s\-_]/g, '') // strip tone marks & spaces
    .replace(/[ກก]/g, 'k')
    .replace(/[ຂຄขคฆ]/g, 'kh')
    .replace(/[ງง]/g, 'ng')
    .replace(/[ຈจ]/g, 'j')
    .replace(/[ສຊศษสชฌซ]/g, 's')
    .replace(/[ຍຢญย]/g, 'y')
    .replace(/[ດฎด]/g, 'd')
    .replace(/[ຕฏต]/g, 't')
    .replace(/[ຖທฐฑฒถทธ]/g, 'th')
    .replace(/[ນณน]/g, 'n')
    .replace(/[ບบ]/g, 'b')
    .replace(/[ປป]/g, 'p')
    .replace(/[ຜພภผพภ]/g, 'ph')
    .replace(/[ຝຟฝฟ]/g, 'f')
    .replace(/[ມม]/g, 'm')
    .replace(/[ຣລรลฬ]/g, 'l')
    .replace(/[ວว]/g, 'w')
    .replace(/[ຫຮหฮ]/g, 'h')
    .replace(/[ອอ]/g, 'o')
    .replace(/[ະາะา]/g, 'a')
    .replace(/[ິີิี]/g, 'i')
    .replace(/[ຶືຶื]/g, 'u')
    .replace(/[ุูຸູ]/g, 'u')
    .replace(/[ເแเแ]/g, 'e')
    .replace(/[ໂโ]/g, 'o')
    .replace(/[ໄໃไใ]/g, 'ai');
}

const SHOP_ACTION_KEYWORDS = [
  'ໂຕະ',
  'table',
  'ຊື້ກັບບ້ານ',
  'ກັບບ້ານ',
  'takeaway',
  'ເຊັກບິນ',
  'ໄລ່ເງິນ',
  'ຄິດເງິນ',
  'ຈ່າຍ',
  'ຮັບເງິນ',
  'ໂອນ',
  'ສະແກນ',
  'ຕິດໜີ້',
  'ເກັບໜີ້',
  'ພັກບິນ',
  'ພັກຜ່ອນ',
  'ງຽບກ່ອນ',
  'sleep',
  'ສະບາຍດີ',
  'ເປີດ',
  'ໜ້າຫຼັກ',
  'ໜ້າຂາຍ',
  'ຈໍຄົວ',
  'ຈໍລູກຄ້າ',
  'ຂາຍໄດ້',
  'ລາຍຮັບ',
  'ຍອດຂາຍ',
  'ເພີ່ມເມນູ',
  'ສ້າງເມນູ',
  'ລົບ',
  'ຍົກເລີກ',
  'ສົ່ງຄົວ',
  'ເອົາ',
  'ສັ່ງ',
  'order',
  'bill',
  'ເມນູ',
];

export function containsWakeOrOrderKeywords(
  rawText: string,
  assistantName: string,
  products: Product[],
  tables: DiningTable[]
): boolean {
  const s = normalizeSpokenTranscript(rawText).toLowerCase();
  if (!s) return false;

  const names = [assistantName, 'ເຄົາເຕີ້', 'ເຄົາເຕີ', 'ຄົນຫຼໍ່', 'ຄົນງາມ', 'counter']
    .map((n) => n.trim().toLowerCase())
    .filter(Boolean);
  if (names.some((n) => s.includes(n))) return true;
  if (SHOP_ACTION_KEYWORDS.some((kw) => s.includes(kw))) return true;

  for (const t of tables) {
    if (s.includes(t.code.toLowerCase()) || (t.nameLo && s.includes(t.nameLo.toLowerCase()))) {
      return true;
    }
  }
  for (const p of products) {
    if ((p.nameLo && s.includes(p.nameLo.toLowerCase())) || (p.name && s.includes(p.name.toLowerCase()))) {
      return true;
    }
  }
  return false;
}

function parseLaoNumber(raw: string): number {
  const cleaned = raw.trim().toLowerCase();
  const num = Number(cleaned.replace(/[^\d.]/g, ''));
  if (Number.isFinite(num) && num > 0) return num;
  if (cleaned === 'ໜຶ່ງ' || cleaned === 'ນຶ່ງ' || cleaned === 'one') return 1;
  if (cleaned === 'ສອງ' || cleaned === 'two') return 2;
  if (cleaned === 'ສາມ' || cleaned === 'three') return 3;
  if (cleaned === 'ສີ່' || cleaned === 'four') return 4;
  if (cleaned === 'ຫ້າ' || cleaned === 'five') return 5;
  if (cleaned === 'ຫົກ' || cleaned === 'six') return 6;
  if (cleaned === 'ເຈັດ' || cleaned === 'seven') return 7;
  if (cleaned === 'ແປດ' || cleaned === 'eight') return 8;
  if (cleaned === 'ເກົ້າ' || cleaned === 'nine') return 9;
  if (cleaned === 'ສິບ' || cleaned === 'ten') return 10;
  return 0;
}

/**
 * Parses zero-quota commands and conversational intents locally (supports both Lao and Thai-script SpeechRecognition).
 */
export function tryParseLocalVoiceCommand(
  rawText: string,
  ctx: {
    assistantName: string;
    products: Product[];
    tables: DiningTable[];
    orders: Order[];
    activeBranchId: string;
  }
): LocalVoiceParseResult | null {
  const rawTrimmed = rawText.trim();
  if (!rawTrimmed) return null;

  // 1. Strict security blocklist (0 API calls)
  if (isRestrictedSecurityIntent(rawTrimmed)) {
    return {
      replyLo:
        'ຂໍອະໄພ ລະບົບສຽງບໍ່ໄດ້ຮັບອະນຸຍາດໃຫ້ເຂົ້າເຖິງການຕັ້ງຄ່າລະບົບ ຫຼື ຂໍ້ມູນຄວາມປອດໄພ ກະລຸນາກົດຈັດການເອງດ້ວຍມືເດີ້.',
      toolCalls: [],
    };
  }

  const text = normalizeSpokenTranscript(rawTrimmed);
  const lower = text.toLowerCase();
  const assistantName = ctx.assistantName || 'ເຄົາເຕີ້';
  const assistantAlias = assistantName.trim().toLowerCase();

  // 2. Sleep command
  if (
    lower.includes('ພັກຜ່ອນ') ||
    lower.includes('ງຽບກ່ອນ') ||
    lower.includes('ໄປພັກ') ||
    lower === 'sleep' ||
    lower.includes('standby')
  ) {
    return {
      replyLo: `ໂດຍ ຂໍອະນຸຍາດພັກຜ່ອນກ່ອນເດີ້ ຖ້າຕ້ອງການຫຍັງເອີ້ນຊື່ ${assistantName} ໄດ້ເລີຍ.`,
      toolCalls: [{ name: 'enterSleepMode', args: {} }],
    };
  }

  // 2b. Greetings, identity, mic check, and short natural acknowledgements
  const hasOrderEntity =
    lower.includes('ໂຕະ') || lower.includes('ຊື້ກັບບ້ານ') || lower.includes('ກັບບ້ານ') || lower.includes('ບິນ');

  if (
    text.length <= 44 &&
    !hasOrderEntity &&
    !lower.includes('ມີເມນູຫຍັງແດ່') &&
    (lower.includes('ສະບາຍດີ') ||
      lower.includes('ໄດ້ຍິນບໍ') ||
      lower.includes('ໄດ້ຍິນ') ||
      lower.includes('ທົດສອບ') ||
      lower.includes('hello') ||
      lower.includes('hi ') ||
      lower === 'hi' ||
      lower.includes('ຂອບໃຈ') ||
      lower.includes('ຊື່ຫຍັງ') ||
      lower.includes('ຊ່ວຍຫຍັງໄດ້') ||
      lower.includes('ເຮັດຫຍັງໄດ້') ||
      lower === 'ໂອເຄ' ||
      lower === assistantAlias ||
      lower === `${assistantAlias} ໆ` ||
      lower === 'ເຄົາເຕີ້' ||
      lower === 'ເຄົາເຕີ')
  ) {
    if (lower.includes('ຂອບໃຈ') || lower === 'ໂອເຄ') {
      return {
        replyLo: `ຍິນດີຫຼາຍເດີ້! ມີຫຍັງໃຫ້ ${assistantName} ຊ່ວຍຕື່ມ ຫຼື ສັ່ງໂຕະໃດບອກໄດ້ເລີຍ.`,
        toolCalls: [],
      };
    }
    if (lower.includes('ຊື່ຫຍັງ') || lower.includes('ຊ່ວຍຫຍັງໄດ້') || lower.includes('ເຮັດຫຍັງໄດ້')) {
      return {
        replyLo: `ຂ້ອຍຊື່ ${assistantName} ເປັນຜູ້ຊ່ວຍປະຈຳຮ້ານ! ສາມາດສັ່ງອໍເດີ້ຂ້າມໂຕະ ຖາມບິນ ຖາມໂຕະວ່າງ ແລະ ສະຫຼຸບຍອດຂາຍມື້ນີ້ໄດ້ເລີຍ.`,
        toolCalls: [],
      };
    }
    return {
      replyLo: `ສະບາຍດີ! ${assistantName} ໄດ້ຍິນຊັດເຈນແລ້ວ. ຈະສັ່ງອໍເດີ້ໂຕະໃດ ຫຼື ໃຫ້ຊ່ວຍຫຍັງບອກໄດ້ເລີຍເດີ້!`,
      toolCalls: [],
    };
  }

  // 2c. Menu summary query (spoken back naturally!)
  if (lower.includes('ມີເມນູຫຍັງແດ່') || lower.includes('ຂາຍຫຍັງແດ່')) {
    const active = ctx.products.filter((p) => p.isActive).slice(0, 6);
    if (active.length === 0) {
      return { replyLo: 'ຕອນນີ້ຍັງບໍ່ທັນມີລາຍການເມນູທີ່ເປີດຂາຍໃນລະບົບເທື່ອ.', toolCalls: [] };
    }
    const listStr = active
      .map((p) => `${p.nameLo || p.name} ${Number(p.price || 0).toLocaleString()} ກີບ`)
      .join(', ');
    return {
      replyLo: `ຕອນນີ້ທາງຮ້ານມີ ${ctx.products.filter((p) => p.isActive).length} ເມນູ ເຊັ່ນ: ${listStr}. ຢາກສັ່ງອັນໃດໃຫ້ໂຕະໃດດີ?`,
      toolCalls: [],
    };
  }

  // 2d. Table availability query
  if (lower.includes('ໂຕະໃດວ່າງ') || lower.includes('ໂຕະວ່າງ')) {
    const branchTables = ctx.tables.filter((t) => !ctx.activeBranchId || t.branchId === ctx.activeBranchId);
    const pool = branchTables.length > 0 ? branchTables : ctx.tables;
    const free = pool.filter((t) => t.status === 'available');
    const busy = pool.filter((t) => t.status !== 'available');
    if (pool.length === 0) {
      return { replyLo: 'ຍັງບໍ່ທັນມີຂໍ້ມູນໂຕະໃນສາຂານີ້ເທື່ອ.', toolCalls: [] };
    }
    const freeNames = free.slice(0, 5).map((t) => t.nameLo || t.code).join(', ');
    const replyLo =
      free.length > 0
        ? `ຕອນນີ້ມີໂຕະວ່າງ ${free.length} ໂຕະ (${freeNames}) ແລະ ມີລູກຄ້ານັ່ງຢູ່ ${busy.length} ໂຕະ.`
        : `ຕອນນີ້ທັງໝົດ ${pool.length} ໂຕະ ເຕັມໝົດແລ້ວເດີ້!`;
    return { replyLo, toolCalls: [] };
  }

  // 2e. Open bills query
  if (lower.includes('ມີບິນຄ້າງບໍ') || lower.includes('ບິນຄ້າງ')) {
    const open = ctx.orders.filter(
      (o) =>
        (!ctx.activeBranchId || o.branchId === ctx.activeBranchId) &&
        o.paymentStatus !== 'paid' &&
        o.status !== 'cancelled'
    );
    if (open.length === 0) {
      return { replyLo: 'ຕອນນີ້ຍັງບໍ່ມີບິນຄ້າງຊຳລະເທື່ອ ທຸກໂຕະເຄຼຍຮຽບຮ້ອຍແລ້ວ.', toolCalls: [] };
    }
    const preview = open
      .slice(0, 4)
      .map((o) => `${o.tableName || 'ກັບບ້ານ'} ${Number(o.netTotal || 0).toLocaleString()} ກີບ`)
      .join(', ');
    return {
      replyLo: `ຕອນນີ້ມີບິນທີ່ກຳລັງເປີດຢູ່ ${open.length} ບິນ: ${preview}. ຕ້ອງການໄລ່ເງິນໂຕະໃດບອກໄດ້ເລີຍ!`,
      toolCalls: [],
    };
  }

  // 3. Today's sales query
  if (
    lower.includes('ມື້ນີ້ຂາຍໄດ້') ||
    lower.includes('ຍອດຂາຍມື້ນີ້') ||
    lower.includes('ລາຍຮັບມື້ນີ້') ||
    lower.includes('ສະຫຼຸບຍອດມື້ນີ້')
  ) {
    return {
      replyLo: '',
      toolCalls: [{ name: 'getShopAnalytics', args: { scope: 'today_summary' } }],
    };
  }

  // 4. Direct navigation / screen switches (short commands only)
  if (text.length <= 42 && !lower.includes('ສັ່ງ') && !lower.includes('ເອົາ')) {
    const navPairs: Array<[string[], string, string]> = [
      [['ໜ້າຫຼັກ', 'home'], 'home', 'ເປີດໜ້າຫຼັກໃຫ້ແລ້ວເດີ້'],
      [['ໜ້າຂາຍ', 'pos', 'ຂາຍໜ້າຮ້ານ'], 'pos', 'ເປີດໜ້າຂາຍ POS ໃຫ້ແລ້ວ'],
      [['ຈໍຄົວແຍກ', 'ຈໍຄົວນອກ', 'kds screen'], 'kds_screen', 'ເປີດໜ້າຕ່າງຈໍຄົວແຍກໃຫ້ແລ້ວ'],
      [['ຈໍຄົວ', 'kds', 'ໜ້າຄົວ'], 'kds', 'ເປີດໜ້າຈໍຄົວ KDS ໃຫ້ແລ້ວ'],
      [['ຈໍລູກຄ້າ', 'ຈໍທີ 2', 'ຈໍ 2', 'customer display'], 'customer_display', 'ເປີດໜ້າຕ່າງຈໍບິນລູກຄ້າໃຫ້ແລ້ວ'],
      [['ຈໍໂຕະວ່າງ', 'tables display', 'ຈໍໂຕະລູກຄ້າ'], 'tables_display', 'ເປີດຈໍສະຖານະໂຕະໃຫ້ແລ້ວ'],
      [['ເວັບອອນລາຍ', 'ໜ້າເວັບ', 'storefront'], 'storefront', 'ເປີດໜ້າເວັບອອນລາຍໃຫ້ແລ້ວ'],
      [['ໜ້າໂຕະ', 'ຈັດການໂຕະ', 'ຜັງໂຕະ'], 'tables', 'ເປີດໜ້າຈັດການໂຕະໃຫ້ແລ້ວ'],
      [['ອໍເດີ້ອອນລາຍ', 'online order'], 'online_orders', 'ເປີດໜ້າອໍເດີ້ອອນລາຍໃຫ້ແລ້ວ'],
      [['ສະມາຊິກ', 'members'], 'members', 'ເປີດໜ້າສະມາຊິກໃຫ້ແລ້ວ'],
      [['ເມນູ', 'ຈັດການເມນູ'], 'menu', 'ເປີດໜ້າຈັດການເມນູໃຫ້ແລ້ວ'],
      [['ສະຕ໋ອກ', 'ສາງ', 'inventory'], 'inventory', 'ເປີດໜ້າສະຕ໋ອກວັດຖຸດິບໃຫ້ແລ້ວ'],
      [['ລາຍງານ', 'dashboard', 'ແດດບອດ'], 'dashboard', 'ເປີດໜ້າລາຍງານໃຫ້ແລ້ວ'],
      [['ການເງິນ', 'finance', 'ບັນຊີໜີ້'], 'finance', 'ເປີດໜ້າການເງິນໃຫ້ແລ້ວ'],
      [['ພະນັກງານ', 'employees'], 'employees', 'ເປີດໜ້າພະນັກງານໃຫ້ແລ້ວ'],
      [['ສູດ', 'recipes'], 'recipes', 'ເປີດໜ້າສູດອາຫານໃຫ້ແລ້ວ'],
      [['ໂປຣໂມຊັ້ນ', 'promotions'], 'promotions', 'ເປີດໜ້າໂປຣໂມຊັ້ນໃຫ້ແລ້ວ'],
      [['ບິນລວມ', 'ປະຫວັດບິນ'], 'daily_bills_history', 'ເປີດໜ້າສະຫຼຸບບິນລວມໃຫ້ແລ້ວ'],
      [['qr ໂອນ', 'ທະນາຄານ', 'bcel'], 'bank_qr', 'ເປີດໜ້າຈໍ QR ຮັບໂອນໃຫ້ແລ້ວ'],
    ];
    for (const [kws, target, replyLo] of navPairs) {
      if (
        (lower.includes('ເປີດ') || lower.includes('ໄປ') || lower.includes('ເບິ່ງ') || lower === kws[0]) &&
        kws.some((k) => lower.includes(k))
      ) {
        return {
          replyLo,
          toolCalls: [{ name: 'controlUiScreen', args: { target } }],
        };
      }
    }
  }

  // 5a. Direct Cash / QR Checkout trigger ("ໂຕະ 1 ຈ່າຍສົດ", "ໂຕະ 1 ສະແກນຈ່າຍ")
  const payMatch = text.match(/(?:ໂຕະ|table|t)\s*([a-zA-Z0-9\u0E80-\u0EFF]+).*(ຈ່າຍສົດເລີຍ|ຈ່າຍສົດ|ສະແກນຈ່າຍ)/i);
  if (payMatch && !lower.includes('ເອົາ') && !lower.includes('ສັ່ງ')) {
    const tableRef = `ໂຕະ ${payMatch[1]}`;
    const isQr = payMatch[2].includes('ສະແກນ');
    const isConfirmedNow = payMatch[2].includes('ເລີຍ');
    return {
      replyLo: '',
      toolCalls: [
        {
          name: 'checkoutBill',
          args: {
            tableQuery: tableRef,
            action: isConfirmedNow ? 'complete_payment' : 'open_modal',
            paymentMethod: isQr ? 'qr' : 'cash',
            confirmedReceived: isConfirmedNow,
          },
        },
      ],
    };
  }

  // 5b. Simple Bill Readback: "ໄລ່ເງິນໂຕະ X" / "ເບິ່ງບິນໂຕະ X" / "ໂຕະ X ເທົ່າໃດ"
  const tableReadMatch = text.match(
    /(?:ໄລ່ເງິນ|ເບິ່ງບິນ|ບິນ|ຍອດ)?\s*(?:ໂຕະ|table|t)\s*([a-zA-Z0-9\u0E80-\u0EFF]+)\s*(?:ເທົ່າໃດ|ມີຫຍັງແດ່|ຈັກກີບ)?/i
  );
  if (
    tableReadMatch &&
    (lower.includes('ໄລ່ເງິນ') ||
      lower.includes('ເທົ່າໃດ') ||
      lower.includes('ເບິ່ງບິນ') ||
      lower.includes('ມີຫຍັງ'))
  ) {
    return {
      replyLo: '',
      toolCalls: [
        {
          name: 'getBillSummary',
          args: { tableQuery: `ໂຕະ ${tableReadMatch[1]}`, showOnCustomerDisplay: true },
        },
      ],
    };
  }

  // 6. Fast multi-table & takeaway order parser (matches both direct Lao/EN names and phonetic skeletons!)
  const isOrderPhrase =
    lower.includes('ໂຕະ') || lower.includes('ຊື້ກັບບ້ານ') || lower.includes('ກັບບ້ານ');
  if (
    isOrderPhrase &&
    !lower.includes('ເພີ່ມເມນູ') &&
    !lower.includes('ລາຄາ') &&
    !lower.includes('ລົບ') &&
    !lower.includes('ຍົກເລີກ')
  ) {
    const segments = text
      .split(/(?=\b(?:ໂຕະ|ຊື້ກັບບ້ານ|ກັບບ້ານ)\b)/gi)
      .map((s) => s.replace(/^[,\s]+|^(?:ແລະ)\s+/gi, '').trim())
      .filter(Boolean);

    const parsedOrders: Array<{
      orderType: 'dine_in' | 'takeaway';
      tableQuery?: string;
      items: Array<{ productQuery: string; qty: number; size?: string }>;
      sendToKds: boolean;
      loadIntoRightBillPanel: boolean;
    }> = [];

    const activeProducts = ctx.products.filter((p) => p.isActive);
    const wantsInstantCashPay = lower.includes('ຈ່າຍສົດເລີຍ') || lower.includes('ຮັບເງິນສົດແລ້ວ');

    let allSegmentsClean = segments.length > 0;
    for (const seg of segments) {
      const segLower = seg.toLowerCase();
      const isTakeawaySeg = segLower.startsWith('ຊື້ກັບບ້ານ') || segLower.startsWith('ກັບບ້ານ');
      let tableQuery: string | undefined;
      let rest = seg;

      if (isTakeawaySeg) {
        rest = seg.replace(/^(?:ຊື້)?ກັບບ້ານ\s*/i, '').trim();
      } else {
        const tm = seg.match(/^ໂຕະ\s*([a-zA-Z0-9]+)\s*(.*)$/i);
        if (!tm) {
          allSegmentsClean = false;
          break;
        }
        tableQuery = `ໂຕະ ${tm[1]}`;
        rest = tm[2].trim();
      }

      if (!rest) {
        allSegmentsClean = false;
        break;
      }

      const productChunk = rest
        .replace(/ຈ່າຍສົດເລີຍ|ຮັບເງິນສົດແລ້ວ|ຈ່າຍເລີຍ|ສົ່ງຄົວ/gi, '')
        .trim();

      if (!productChunk) {
        allSegmentsClean = false;
        break;
      }

      const matchedItems: Array<{ productQuery: string; qty: number; size?: string }> = [];
      let remaining = productChunk;
      const sortedProducts = [...activeProducts].sort(
        (a, b) => (b.nameLo || b.name).length - (a.nameLo || a.name).length
      );

      // Pass A: exact substring match in Lao or English
      for (const p of sortedProducts) {
        const candidates = [p.nameLo, p.name].filter(Boolean);
        for (const cand of candidates) {
          const idx = remaining.toLowerCase().indexOf(cand.toLowerCase());
          if (idx >= 0) {
            const after = remaining.slice(idx + cand.length);
            const qtyAfterMatch = after.match(
              /^\s*(?:ຖ້ວຍ|ຈອກ|ຈານ|ອັນ|ທີ່)?\s*(?:ນ້ອຍ|ກາງ|ໃຫຍ່)?\s*(\d+|ໜຶ່ງ|ນຶ່ງ|ສອງ|ສາມ|ສີ່|ຫ້າ|ຫົກ|ເຈັດ|ແປດ|ເກົ້າ|ສິບ)/i
            );
            const sizeMatch = after.match(/^\s*(?:ຖ້ວຍ|ຈອກ)?\s*(ນ້ອຍ|ກາງ|ໃຫຍ່|S|M|L)/i);
            const qtyBeforeMatch = remaining
              .slice(0, idx)
              .match(/(\d+|ໜຶ່ງ|ນຶ່ງ|ສອງ|ສາມ|ສີ່|ຫ້າ|ຫົກ|ເຈັດ|ແປດ|ເກົ້າ|ສິບ)\s*(?:ຖ້ວຍ|ຈອກ|ຈານ|ອັນ|ທີ່)?\s*$/i);
            const qty = qtyAfterMatch
              ? parseLaoNumber(qtyAfterMatch[1])
              : qtyBeforeMatch
                ? parseLaoNumber(qtyBeforeMatch[1])
                : 1;
            const size = sizeMatch ? sizeMatch[1] : undefined;
            matchedItems.push({ productQuery: p.nameLo || p.name, qty: Math.max(1, qty), size });
            remaining = (
              remaining.slice(0, idx) +
              ' ' +
              remaining.slice(idx + cand.length + (qtyAfterMatch?.[0]?.length || 0))
            ).trim();
            break;
          }
        }
      }

      // Pass B: phonetic skeleton match if SpeechRecognition outputted Thai or slightly different spelling
      if (matchedItems.length === 0) {
        const tokens = remaining.split(/[\s,]+/).filter(Boolean);
        for (const tok of tokens) {
          if (/^\d+$/.test(tok)) continue;
          const tokSkel = toPhoneticSkeleton(tok);
          if (tokSkel.length < 2) continue;
          const match = sortedProducts.find((p) => {
            const pSkel = toPhoneticSkeleton(p.nameLo || p.name);
            return pSkel.includes(tokSkel) || tokSkel.includes(pSkel);
          });
          if (match) {
            const tokIdx = remaining.indexOf(tok);
            const after = tokIdx >= 0 ? remaining.slice(tokIdx + tok.length) : '';
            const qtyMatch = after.match(/^\s*(?:ຖ້ວຍ|ຈອກ|ຈານ)?\s*(\d+)/);
            const qty = qtyMatch ? parseLaoNumber(qtyMatch[1]) : 1;
            matchedItems.push({ productQuery: match.nameLo || match.name, qty: Math.max(1, qty) });
            remaining = remaining
              .replace(tok, ' ')
              .replace(qtyMatch?.[0] || '', ' ')
              .trim();
          }
        }
      }

      const leftoverClean = remaining
        .replace(/^(?:ແລະ|ກັບ|ເອົາ|ສັ່ງ|ຖ້ວຍ|ຈອກ|ຈານ|ນ້ອຍ|ກາງ|ໃຫຍ່|\s)+$/gi, '')
        .trim();

      if (matchedItems.length === 0 || leftoverClean.length > 3) {
        allSegmentsClean = false;
        break;
      }

      parsedOrders.push({
        orderType: isTakeawaySeg ? 'takeaway' : 'dine_in',
        tableQuery,
        items: matchedItems,
        sendToKds: true,
        loadIntoRightBillPanel: true,
      });
    }

    if (allSegmentsClean && parsedOrders.length > 0) {
      const toolCalls: Array<{ name: string; args: Record<string, unknown> }> = [
        { name: 'orderItems', args: { orders: parsedOrders } },
      ];
      if (wantsInstantCashPay && parsedOrders.length === 1) {
        toolCalls.push({
          name: 'checkoutBill',
          args: {
            tableQuery:
              parsedOrders[0].orderType === 'takeaway'
                ? 'takeaway'
                : parsedOrders[0].tableQuery || 'current',
            action: 'complete_payment',
            paymentMethod: 'cash',
            confirmedReceived: true,
          },
        });
      }
      return { replyLo: '', toolCalls };
    }
  }

  return null;
}

/**
 * Generates a friendly two-way conversational Lao voice reply when operating in 100% Free Keyless Mode
 * (without GEMINI_API_KEY) and the user speaks natural dialogue that didn't map to an exact POS tool.
 */
export function buildFreeConversationalFallback(rawText: string, assistantName: string): string {
  const clean = rawText.trim();
  const norm = normalizeSpokenTranscript(clean).toLowerCase();
  const name = assistantName || 'ເຄົາເຕີ້';

  if (norm.includes('ໂຕະ')) {
    return `${name} ໄດ້ຍິນວ່າ "${clean}" — ລອງລະບຸຊື່ເມນູຕາມຫຼັງໂຕະ ເຊັ່ນ "ໂຕະ 1 ເຝີ 2 ຖ້ວຍ" ຫຼື ຖາມ "ໄລ່ເງິນໂຕະ 1" ເດີ້!`;
  }
  if (norm.includes('ເມນູ') || norm.includes('ກິນ') || norm.includes('ດື່ມ')) {
    return `ຖ້າຢາກຮູ້ລາຍການອາຫານ ຖາມວ່າ "ມີເມນູຫຍັງແດ່" ໄດ້ເລີຍເດີ້ ດຽວ ${name} ອ່ານໃຫ້ຟັງ!`;
  }
  return `${name} ໄດ້ຍິນວ່າ "${clean}". ສາມາດສັ່ງອໍເດີ້ ເຊັ່ນ "ໂຕະ 1 ເຝີ 2", ຖາມ "ໂຕະໃດວ່າງ", "ມີເມນູຫຍັງແດ່", ຫຼື "ມື້ນີ້ຂາຍໄດ້ເທົ່າໃດ" ໄດ້ເລີຍເດີ້!`;
}
