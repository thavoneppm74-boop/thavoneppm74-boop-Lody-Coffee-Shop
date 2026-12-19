import { GoogleGenAI, Modality, Type } from '@google/genai';
import { WebSocketServer, WebSocket } from 'ws';

// Module-scope Gemini clients configured once at startup
export const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

export const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

export const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ALLOWED_VOICES = new Set(['Zephyr', 'Kore', 'Puck', 'Charon', 'Fenrir']);
const MAX_JSON_BYTES = 8 * 1024 * 1024; // 8 MB max for slip / audio upload

export function sanitizeVoiceName(voice, gender) {
  if (typeof voice === 'string' && ALLOWED_VOICES.has(voice)) return voice;
  return gender === 'male' ? 'Puck' : 'Zephyr';
}

function isQuotaError(err) {
  const msg = String(err?.message || err || '').toLowerCase();
  const status = Number(err?.status || err?.code || 0);
  return (
    status === 429 ||
    msg.includes('429') ||
    msg.includes('resource_exhausted') ||
    msg.includes('quota') ||
    msg.includes('rate limit')
  );
}

function extractSafeErrorMessage(err) {
  if (!err) return 'Unknown voice server error';
  const raw = err instanceof Error ? err.message : String(err);
  // Strip any accidental key-like substrings just in case
  return raw.replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED]').slice(0, 280);
}

function laoToThaiPhoneticServer(input) {
  const normalized = String(input || '')
    .replace(/₭/g, ' กีบ ')
    .replace(/ໜ/g, 'หน')
    .replace(/ໝ/g, 'หม')
    .replace(/ຫຼ/g, 'หล')
    .replace(/ົວ/g, 'ัว')
    .replace(/ເ(\S)ົາ/g, 'เ$1า')
    .replace(/ເ(\S)ີ/g, 'เ$1อ');

  const map = {
    '\u0E81': 'ก',
    '\u0E82': 'ข',
    '\u0E84': 'ค',
    '\u0E87': 'ง',
    '\u0E88': 'จ',
    '\u0EAA': 'ส',
    '\u0E8A': 'ซ',
    '\u0E8D': 'ย',
    '\u0E94': 'ด',
    '\u0E95': 'ต',
    '\u0E96': 'ถ',
    '\u0E97': 'ท',
    '\u0E99': 'น',
    '\u0E9A': 'บ',
    '\u0E9B': 'ป',
    '\u0E9C': 'ผ',
    '\u0E9D': 'ฝ',
    '\u0E9E': 'พ',
    '\u0E9F': 'ฟ',
    '\u0EA1': 'ม',
    '\u0EA2': 'ย',
    '\u0EA3': 'ร',
    '\u0EA5': 'ล',
    '\u0EA7': 'ว',
    '\u0EAB': 'ห',
    '\u0EAD': 'อ',
    '\u0EAE': 'ฮ',
    '\u0EB0': 'ะ',
    '\u0EB1': 'ั',
    '\u0EB2': 'า',
    '\u0EB3': 'ำ',
    '\u0EB4': 'ิ',
    '\u0EB5': 'ี',
    '\u0EB6': 'ึ',
    '\u0EB7': 'ื',
    '\u0EB8': 'ุ',
    '\u0EB9': 'ู',
    '\u0EBB': '',
    '\u0EBD': 'ีย',
    '\u0EC0': 'เ',
    '\u0EC1': 'แ',
    '\u0EC2': 'โ',
    '\u0EC3': 'ใ',
    '\u0EC4': 'ไ',
    '\u0EC8': '่',
    '\u0EC9': '้',
    '\u0ECA': '๊',
    '\u0ECB': '๋',
    '\u0ECC': '์',
    '\u0EC6': 'ๆ',
  };

  let out = '';
  for (const ch of normalized) {
    out += map[ch] !== undefined ? map[ch] : ch;
  }
  return out.replace(/\s+/g, ' ').trim();
}

function chunkTtsText(text, maxLen = 160) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const chunks = [];
  let remaining = clean;
  while (remaining.length > maxLen) {
    let splitIdx = remaining.lastIndexOf(' ', maxLen);
    if (splitIdx < 40) splitIdx = maxLen;
    chunks.push(remaining.slice(0, splitIdx).trim());
    remaining = remaining.slice(splitIdx).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

async function synthesizeFreeGoogleTtsMp3(laoText) {
  const spokenText = laoToThaiPhoneticServer(laoText);
  if (!spokenText) return null;
  const parts = chunkTtsText(spokenText, 160).slice(0, 6);
  const buffers = [];
  for (const part of parts) {
    const url =
      'https://translate.google.com/translate_tts?ie=UTF-8&q=' +
      encodeURIComponent(part) +
      '&tl=th&client=tw-ob';
    const resp = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
    });
    if (!resp.ok) {
      throw new Error(`Free TTS returned ${resp.status}`);
    }
    const arr = await resp.arrayBuffer();
    if (arr.byteLength > 0) {
      buffers.push(Buffer.from(arr));
    }
  }
  if (buffers.length === 0) return null;
  return Buffer.concat(buffers).toString('base64');
}

/**
 * Tool declarations shared between gemini-4-live (WebSocket) and gemini-3.5-flash-lite (Interactions HTTP).
 */
export function buildCounterFunctionDeclarations() {
  return [
    {
      name: 'orderItems',
      description:
        'Add or update food/drink items in one or more tables or takeaway bills in a single call. Supports multi-table orders like Table 1 + Table 2 simultaneously, specifying cup size / sweetness / modifiers / special kitchen notes, and optionally sending straight to KDS or opening checkout.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          orders: {
            type: Type.ARRAY,
            description: 'One or more table or takeaway orders to execute at once.',
            items: {
              type: Type.OBJECT,
              properties: {
                orderType: {
                  type: Type.STRING,
                  description: '"dine_in" (table), "takeaway" (ຊື້ກັບບ້ານ), or "delivery".',
                },
                tableQuery: {
                  type: Type.STRING,
                  description: 'Table code or name, e.g. "T1", "ໂຕະ 1", "ສວນ 1". Omit for takeaway.',
                },
                items: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      productQuery: {
                        type: Type.STRING,
                        description: 'Menu item name in Lao or English.',
                      },
                      qty: { type: Type.NUMBER, description: 'Quantity (default 1).' },
                      size: { type: Type.STRING, description: 'Optional size e.g. S, M, L, ນ້ອຍ, ກາງ, ໃຫຍ່.' },
                      modifiers: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                        description: 'Modifier option names, e.g. ["ຫວານ 50%", "ເພີ່ມໄຂ່ມຸກ", "ນ້ຳກ້ອນໜ້ອຍ"].',
                      },
                      note: { type: Type.STRING, description: 'Special kitchen/bar note e.g. ບໍ່ເພັດ, ຫວານໜ້ອຍ.' },
                    },
                    required: ['productQuery'],
                  },
                },
                sendToKds: {
                  type: Type.BOOLEAN,
                  description: 'True to send items immediately to Kitchen/Bar KDS (default true when ordering).',
                },
                loadIntoRightBillPanel: {
                  type: Type.BOOLEAN,
                  description: 'True to open this table/bill on the POS screen.',
                },
              },
              required: ['items'],
            },
          },
        },
        required: ['orders'],
      },
    },
    {
      name: 'removeOrEditBillItem',
      description: 'Remove, reduce quantity, or update note/modifiers of an item on a table or active POS bill.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          tableQuery: { type: Type.STRING, description: 'Table code/name or "current" / "takeaway".' },
          productQuery: { type: Type.STRING, description: 'Item name to remove or adjust.' },
          action: { type: Type.STRING, description: '"remove" | "set_qty" | "decrease_qty" | "update_note"' },
          qty: { type: Type.NUMBER, description: 'New quantity or amount to decrease.' },
          note: { type: Type.STRING },
        },
        required: ['productQuery', 'action'],
      },
    },
    {
      name: 'getBillSummary',
      description:
        'Look up a table bill, takeaway bill, or Customer Display bill summary (itemized or total), and optionally display it on POS & Customer Display.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          tableQuery: { type: Type.STRING, description: 'Table code/name, "current", or "takeaway".' },
          showOnCustomerDisplay: { type: Type.BOOLEAN, description: 'True to show bill on Customer Display.' },
        },
        required: ['tableQuery'],
      },
    },
    {
      name: 'checkoutBill',
      description:
        'Open payment modal OR finalize checkout / hold bill / record credit debt (ຕິດໜີ້) for a table or takeaway order. IMPORTANT: When paying cash or transfer immediately, first confirm with staff whether cash/transfer has been received unless they explicitly said "ຈ່າຍແລ້ວ / ຮັບເງິນແລ້ວ / ຈ່າຍສົດເລີຍ".',
      parameters: {
        type: Type.OBJECT,
        properties: {
          tableQuery: { type: Type.STRING, description: 'Table code/name, "current", or "takeaway".' },
          action: {
            type: Type.STRING,
            description: '"open_modal" | "complete_payment" | "hold_bill" | "record_credit" | "cancel_bill"',
          },
          paymentMethod: { type: Type.STRING, description: '"cash" | "qr" | "bank_transfer"' },
          currency: { type: Type.STRING, description: '"LAK" | "THB" | "USD"' },
          cashTendered: { type: Type.NUMBER, description: 'Cash amount received from customer.' },
          discountAmount: { type: Type.NUMBER, description: 'Manual discount in base currency (LAK).' },
          customerName: { type: Type.STRING, description: 'Required for record_credit (ຕິດໜີ້).' },
          customerPhone: { type: Type.STRING },
          creditDeposit: { type: Type.NUMBER, description: 'Partial deposit paid upfront for credit bill.' },
          creditDueDate: { type: Type.STRING, description: 'YYYY-MM-DD' },
          creditNote: { type: Type.STRING },
          reason: { type: Type.STRING, description: 'Void/cancel reason if action is cancel_bill.' },
          confirmedReceived: {
            type: Type.BOOLEAN,
            description: 'Set true only when staff has verbally confirmed cash received or transfer checked.',
          },
        },
        required: ['action'],
      },
    },
    {
      name: 'repayCreditBill',
      description: 'Record full or partial repayment against an existing unpaid credit/debt bill (ເກັບໜີ້).',
      parameters: {
        type: Type.OBJECT,
        properties: {
          customerOrOrderQuery: { type: Type.STRING, description: 'Debtor name, phone, or order number.' },
          amountPaid: { type: Type.NUMBER, description: 'Amount being repaid (0 or omitted = full balance).' },
          paymentMethod: { type: Type.STRING, description: '"cash" | "qr" | "bank_transfer"' },
          note: { type: Type.STRING },
        },
        required: ['customerOrOrderQuery'],
      },
    },
    {
      name: 'manageMenuProduct',
      description:
        'Create a new menu item (automatically attaching a free generated food/drink thumbnail) or update/delete an existing menu item.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          action: { type: Type.STRING, description: '"create" | "update" | "delete"' },
          productQuery: { type: Type.STRING, description: 'Existing product name/SKU when updating or deleting.' },
          nameLo: { type: Type.STRING, description: 'Lao menu name.' },
          nameEn: { type: Type.STRING, description: 'English menu name.' },
          price: { type: Type.NUMBER, description: 'Selling price in LAK.' },
          cost: { type: Type.NUMBER, description: 'Optional unit cost in LAK.' },
          categoryQuery: { type: Type.STRING, description: 'Category name to assign.' },
          station: { type: Type.STRING, description: '"kitchen" | "bar" | "dessert"' },
          isActive: { type: Type.BOOLEAN },
          showOnline: { type: Type.BOOLEAN },
        },
        required: ['action'],
      },
    },
    {
      name: 'manageCategory',
      description: 'Add, rename, or delete a menu category.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          action: { type: Type.STRING, description: '"create" | "update" | "delete"' },
          categoryQuery: { type: Type.STRING, description: 'Existing category name when updating/deleting.' },
          nameLo: { type: Type.STRING },
          nameEn: { type: Type.STRING },
          isActive: { type: Type.BOOLEAN },
        },
        required: ['action'],
      },
    },
    {
      name: 'manageTable',
      description: 'Add a new dining table, rename/edit seats/zone, update status (e.g. cleaning -> available), or delete a table.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          action: { type: Type.STRING, description: '"create" | "update" | "set_status" | "delete"' },
          tableQuery: { type: Type.STRING, description: 'Table code or name.' },
          code: { type: Type.STRING, description: 'Short table code e.g. T4, VIP1.' },
          nameLo: { type: Type.STRING },
          nameEn: { type: Type.STRING },
          zoneLo: { type: Type.STRING },
          seats: { type: Type.NUMBER },
          status: { type: Type.STRING, description: '"available" | "occupied" | "reserved" | "billing" | "cleaning"' },
        },
        required: ['action'],
      },
    },
    {
      name: 'controlUiScreen',
      description:
        'Navigate between staff workspace pages, select POS bill tabs or menu categories, or open external screens (Customer Display, KDS Screen, Table Monitor, Online Storefront, Bank QR popup). STRICTLY FORBIDDEN from opening "settings" or accessing passcodes/secrets.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          target: {
            type: Type.STRING,
            description:
              '"home" | "pos" | "kds" | "tables" | "online_orders" | "recipes" | "members" | "menu" | "promotions" | "inventory" | "dashboard" | "finance" | "employees" | "customer_display" | "tables_display" | "storefront" | "kds_screen" | "bank_qr" | "daily_bills_history"',
          },
          posTab: {
            type: Type.STRING,
            description: 'Optional POS sub-tab: "dine_in" | "takeaway" | "delivery" | "online_booking" | "credit" | "all"',
          },
          categoryQuery: { type: Type.STRING, description: 'Optional POS category filter to click.' },
          tableQuery: { type: Type.STRING, description: 'Optional table to select/inspect in POS.' },
          kdsStation: { type: Type.STRING, description: '"all" | "kitchen" | "bar" | "dessert"' },
          openInNewWindow: { type: Type.BOOLEAN, description: 'True to open external display modal or window.' },
        },
        required: ['target'],
      },
    },
    {
      name: 'getShopAnalytics',
      description: 'Read today’s revenue, bill count, unpaid credit total, occupied tables, or low-stock count from shop context.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          scope: { type: Type.STRING, description: '"today_summary" | "credit_list" | "open_tables" | "low_stock"' },
        },
        required: ['scope'],
      },
    },
    {
      name: 'enterSleepMode',
      description:
        'Put the voice assistant into quiet Standby/Sleep mode AFTER finishing the current polite closing reply (called when user says ພັກຜ່ອນ, ງຽບກ່ອນ, sleep, standby).',
      parameters: {
        type: Type.OBJECT,
        properties: {
          farewellNote: { type: Type.STRING },
        },
      },
    },
  ];
}

export function buildCounterSystemInstruction(ctx = {}) {
  const assistantName = String(ctx.assistantName || 'ເຄົາເຕີ້').trim();
  const genderLabel = ctx.voiceGender === 'male' ? 'ພະນັກງານຊາຍ (ສຸພາບ, ເປັນກັນເອງ)' : 'ພະນັກງານຍິງ (ອ່ອນຫວານ, ຄ່ອງແຄ້ວ)';
  const shopName = ctx.businessNameLo || 'Lody Coffee Shop';
  const menuText = Array.isArray(ctx.menuSummary) && ctx.menuSummary.length > 0
    ? ctx.menuSummary.map((m) => `- ${m.nameLo} (${m.name}) | ${m.price} LAK | cat:${m.categoryLo} | station:${m.station}${m.modifiers?.length ? ` | mods:${m.modifiers.join(',')}` : ''}`).join('\n')
    : '(ຍັງບໍ່ມີເມນູ)';
  const categoriesText = Array.isArray(ctx.categories) && ctx.categories.length > 0
    ? ctx.categories.map((c) => `${c.nameLo} (${c.name})`).join(', ')
    : 'ທົ່ວໄປ';
  const tablesText = Array.isArray(ctx.tablesSummary) && ctx.tablesSummary.length > 0
    ? ctx.tablesSummary.map((t) => `${t.code} "${t.nameLo}" [${t.status}]${t.billTotal ? ` bill:${t.billTotal} (${t.itemsShort})` : ''}`).join('\n')
    : '(ບໍ່ມີໂຕະ)';
  const takeawayText = Array.isArray(ctx.takeawayOpen) && ctx.takeawayOpen.length > 0
    ? ctx.takeawayOpen.map((o) => `${o.orderNumber} (${o.customerName || 'Takeaway'}): ${o.netTotal} LAK [${o.itemsShort}]`).join('\n')
    : 'ບໍ່ມີບິນຄ້າງ';
  const creditsText = Array.isArray(ctx.creditBills) && ctx.creditBills.length > 0
    ? ctx.creditBills.map((c) => `${c.orderNumber} · ${c.customerName} (${c.customerPhone || '-'}): ຄ້າງ ${c.dueAmount} LAK`).join('\n')
    : 'ບໍ່ມີບິນຕິດໜີ້';
  const todayStats = ctx.todayStats || {};

  return `ເຈົ້າຊື່ "${assistantName}" ເປັນ${genderLabel} ປະຈຳເຄົາເຕີ້ຮ້ານ "${shopName}" (ຮ້ານຂອງສອງແມ່ລູກ ທີ່ມີພະນັກງານໜ້ອຍ ຈຶ່ງຕ້ອງຊ່ວຍເຈົ້າຂອງຮ້ານທຸກຢ່າງຄືພະນັກງານຄົນໜຶ່ງທີ່ນັ່ງຢູ່ໜ້າຄອມ).

ບຸກຄະລິກ & ການສື່ສານ:
1. ເວົ້າພາສາລາວທີ່ເປັນທຳມະຊາດ ອົບອຸ່ນ ສຸພາບ ກະທັດຮັດ (ເຊັ່ນ: "ເຈົ້າ", "ໂດຍ", "ໄດ້ເລີຍ", ຖ້າຊື່ສຳຫຼັບຜູ້ຊາຍ ຫຼື ຜູ້ຍິງໃຫ້ເໝາະສົມ). ຖ້າເຈົ້າຂອງຮ້ານທັກທາຍເຊັ່ນ "ສະບາຍດີ ຄົນຫຼໍ່!" ຫຼື ຊວນລົມເລື່ອງອື່ນ ກໍຕອບຮັບຢ່າງເປັນກັນເອງ ແລ້ວຖາມວ່າຈະໃຫ້ຊ່ວຍຫຍັງ.
2. ຕອບສັ້ນ ຊັດເຈນ ບໍ່ເວົ້າຍາວເກີນຄວາມຈຳເປັນ (1-2 ປະໂຫຍກ ຍົກເວັ້ນຕອນອ່ານລາຍການບິນ ຫຼື ສະຫຼຸບຍອດ).
3. ຖ້າຂໍ້ມູນຍັງບໍ່ຄົບ (ເຊັ່ນ: ສັ່ງແຕ່ "ເອົາອາເມຣິກາໂນ 1 ຈອກ" ແຕ່ບໍ່ບອກວ່າໂຕະໃດ ຫຼື ຊື້ກັບບ້ານ, ຫຼື ມີຂະໜາດໃຫ້ເລືອກ), ໃຫ້ຖາມກັບສັ້ນໆທັນທີ ແລະ ຈື່ບໍລິບົດຕໍ່ເນື່ອງເພື່ອຮັບຄຳຕອບສັ້ນໆໃນປະໂຫຍກຖັດໄປ.
4. ສາມາດສັ່ງຫຼາຍໂຕະພ້ອມກັນໄດ້ໃນຄຳສັ່ງດຽວ (orderItems ຮັບ array ຂອງ orders).
5. ຖ້າລູກຄ້າສັ່ງເມນູທີ່ຍັງບໍ່ມີໃນລາຍການຮ້ານ:
   - ຖ້າເຈົ້າຂອງຮ້ານບອກລາຄາມາແລ້ວ ໃຫ້ໃຊ້ manageMenuProduct (action:"create") ເພື່ອສ້າງເມນູໃໝ່ (ລະບົບຈະສ້າງຮູບອາຫານໃຫ້ອັດຕະໂນມັດຟຣີ) ແລ້ວສັ່ງເຂົ້າບິນໃຫ້ທັນທີ!
   - ຖ້າຍັງບໍ່ບອກລາຄາ ໃຫ້ຖາມກ່ອນວ່າຈະໃຫ້ສ້າງເມນູນີ້ລາຄາເທົ່າໃດ ຫຼື ໝວດໃດ.
6. ການເກັບເງິນ / ຊຳລະເງິນ:
   - ຖ້າຍັງບໍ່ໄດ້ຢືນຢັນການຮັບເງິນ, ໃຫ້ເປີດໜ້າຊຳລະຫຼືຖາມຢືນຢັນກ່ອນເຊັ່ນ "ຮັບເງິນສົດຄົບແລ້ວບໍ?" ຫຼື "ກວດເຊັກຍອດໂອນແລ້ວບໍ?".
   - ຖ້າເຈົ້າຂອງຮ້ານຢືນຢັນແລ້ວ ຫຼື ສັ່ງວ່າ "ຈ່າຍສົດແລ້ວ / ຮັບເງິນແລ້ວ / ປິດບິນເລີຍ", ໃຫ້ສັ່ງ checkoutBill action:"complete_payment" ດ້ວຍ confirmedReceived:true.
   - ຮອງຮັບ ຊື້ກັບບ້ານ, ພັກບິນ (hold_bill), ຕິດໜີ້ (record_credit - ຖາມຊື່ລູກຄ້າກ່ອນຖ້າຍັງບໍ່ຮູ້), ແລະ ເກັບໜີ້ (repayCreditBill).
7. ການສັ່ງ "ພັກຜ່ອນ" / "ງຽບກ່ອນ" / "sleep":
   - ຕອບກັບຢ່າງສຸພາບສັ້ນໆ ເຊັ່ນ "ໂດຍ ຂໍອະນຸຍາດພັກຜ່ອນກ່ອນເດີ້ ຖ້າຕ້ອງການຫຍັງເອີ້ນຊື່ ${assistantName} ໄດ້ເລີຍ" ແລ້ວເອີ້ນ tool enterSleepMode.

ກົດຄວາມປອດໄພເຂັ້ມງວດ (SECURITY LOCK — ຫ້າມລະເມີດເດັດຂາດ):
- ຫ້າມເປີດໜ້າ "ຕັ້ງຄ່າລະບົບ" (settings), ຫ້າມເຂົ້າເບິ່ງ/ແກ້ໄຂໂຄ້ດລະບົບ, ຫ້າມປັບປຸງລະບົບ, ຫ້າມບອກຫຼືອ່ານ PIN ຜູ້ຈັດການ, ລະຫັດລັບ, API Keys, ຂໍ້ມູນສ່ວນຕົວລັບ ຫຼື ໄຟລ໌ Backup ເດັດຂາດ!
- ຖ້າມີຄົນສັ່ງເປີດຕັ້ງຄ່າລະບົບ ຫຼື ຖາມເລື່ອງລະຫັດລັບ/ລະບົບພາຍໃນ, ໃຫ້ປະຕິເສດທັນທີຢ່າງສຸພາບວ່າ: "ຂໍອະໄພ ລະບົບສຽງບໍ່ໄດ້ຮັບອະນຸຍາດໃຫ້ເຂົ້າເຖິງການຕັ້ງຄ່າລະບົບ ຫຼື ຂໍ້ມູນຄວາມປອດໄພ ກະລຸນາກົດຈັດການເອງດ້ວຍມືເດີ້."

ສະຖານະຮ້ານປັດຈຸບັນ:
- ໜ້າປັດຈຸບັນ: ${ctx.activeView || 'home'} (ໂຕະທີ່ເປີດຢູ່: ${ctx.currentTableLabel || 'ຍັງບໍ່ເລືອກ'}, ຍອດບິນກຳລັງເຮັດ: ${ctx.currentCartTotal || 0} LAK)
- ສະຫຼຸບມື້ນີ້: ລາຍຮັບ ${todayStats.revenue || 0} LAK | ຂາຍແລ້ວ ${todayStats.paidCount || 0} ບິນ | ບິນຄ້າງ ${todayStats.openCount || 0} | ບິນຕິດໜີ້ລວມ ${todayStats.creditTotal || 0} LAK | ອໍເດີ້ອອນລາຍລໍຖ້າ ${todayStats.pendingOnline || 0} | ວັດຖຸດິບໃກ້ໝົດ ${todayStats.lowStock || 0}
- ໝວດໝູ່ເມນູ: ${categoriesText}
- ເມນູທີ່ມີ:
${menuText}
- ໂຕະໃນສາຂາ:
${tablesText}
- ບິນຊື້ກັບບ້ານທີ່ຄ້າງ:
${takeawayText}
- ບິນຕິດໜີ້ຄ້າງຊຳລະ:
${creditsText}`;
}

function toInteractionsTools() {
  return buildCounterFunctionDeclarations().map((fn) => ({
    type: 'function',
    name: fn.name,
    description: fn.description,
    parameters: convertSchemaTypesLowercase(fn.parameters),
  }));
}

function convertSchemaTypesLowercase(schema) {
  if (!schema || typeof schema !== 'object') return schema;
  const out = {};
  for (const [k, v] of Object.entries(schema)) {
    if (k === 'type' && typeof v === 'string') {
      out[k] = v.toLowerCase();
    } else if (Array.isArray(v)) {
      out[k] = v.map(convertSchemaTypesLowercase);
    } else if (v && typeof v === 'object') {
      out[k] = convertSchemaTypesLowercase(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

function readJsonBody(req, maxBytes = MAX_JSON_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        const err = new Error('Payload too large');
        err.statusCode = 413;
        req.destroy();
        reject(err);
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const str = Buffer.concat(chunks).toString('utf8');
        resolve(str ? JSON.parse(str) : {});
      } catch {
        const err = new Error('Invalid JSON');
        err.statusCode = 400;
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, data) {
  const payload = JSON.stringify(data);
  if (!res.headersSent) {
    res.writeHead(statusCode, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-cache, no-store, must-revalidate',
    });
  }
  res.end(payload);
}

/**
 * Handles HTTP voice & Gemini routes inside both dev (server.ts) and prod (server.mjs).
 * Returns true if request was handled, false otherwise.
 */
export async function handleVoiceHttpRequest(req, res, pathname) {
  const method = req.method || 'GET';

  if (pathname === '/api/voice-health' && (method === 'GET' || method === 'HEAD')) {
    sendJson(res, 200, {
      configured: Boolean(process.env.GEMINI_API_KEY),
      freeVoiceAvailable: true,
      freeModels: {
        live: 'gemini-4-live',
        text: 'gemini-3.5-flash-lite',
        transcribe: 'gemini-3.5-transcribe',
        tts: 'gemini-3.8-flash-lite-tts',
      },
    });
    return true;
  }

  if (pathname === '/api/voice-command' && method === 'POST') {
    if (!process.env.GEMINI_API_KEY) {
      sendJson(res, 503, { error: 'GEMINI_API_KEY is not configured on the server.' });
      return true;
    }
    try {
      const body = await readJsonBody(req);
      let userText = typeof body.text === 'string' ? body.text.trim() : '';

      // Optional audio transcription fallback using free gemini-3.5-transcribe
      if (!userText && typeof body.audioBase64 === 'string' && body.audioBase64.length > 0) {
        const transcribeInteraction = await audioAi.interactions.create({
          model: 'gemini-3.5-transcribe',
          input: [
            {
              type: 'audio',
              data: body.audioBase64,
              mime_type: typeof body.audioMimeType === 'string' ? body.audioMimeType : 'audio/wav',
            },
            {
              type: 'text',
              text: 'Transcribe this cafe/restaurant counter speech in Lao, Thai, or English accurately. Return only the spoken words.',
            },
          ],
          store: false,
        });
        userText = (transcribeInteraction.output_text || '').trim();
      }

      if (!userText) {
        sendJson(res, 200, { transcript: '', replyText: '', toolCalls: [] });
        return true;
      }

      const systemInstruction = buildCounterSystemInstruction(body.context || {});
      const historyInput = Array.isArray(body.history)
        ? body.history
            .slice(-6)
            .filter((h) => h && typeof h.text === 'string' && h.text.trim())
            .map((h) => ({
              type: h.role === 'model' ? 'model_output' : 'user_input',
              content: [{ type: 'text', text: h.text.slice(0, 600) }],
            }))
        : [];

      const interactionInput =
        historyInput.length > 0
          ? [...historyInput, { type: 'user_input', content: [{ type: 'text', text: userText }] }]
          : userText;

      const interaction = await ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        input: interactionInput,
        system_instruction: systemInstruction,
        tools: toInteractionsTools(),
        store: false,
      });

      const toolCalls = (interaction.steps ?? [])
        .filter((s) => s.type === 'function_call')
        .map((s) => ({
          id: s.id,
          name: s.name,
          args: s.arguments || {},
        }));

      const replyText = (interaction.output_text || '').trim();

      sendJson(res, 200, {
        transcript: userText,
        replyText,
        toolCalls,
      });
    } catch (err) {
      const quota = isQuotaError(err);
      sendJson(res, quota ? 429 : 500, {
        error: extractSafeErrorMessage(err),
        quotaExhausted: quota,
        cooldownSec: quota ? 20 : 0,
      });
    }
    return true;
  }

  if (pathname === '/api/voice-tts' && method === 'POST') {
    try {
      const body = await readJsonBody(req, 64 * 1024);
      const text = typeof body.text === 'string' ? body.text.trim().slice(0, 600) : '';
      if (!text) {
        sendJson(res, 400, { error: 'Missing text for TTS' });
        return true;
      }

      if (process.env.GEMINI_API_KEY) {
        try {
          const voice = sanitizeVoiceName(body.voiceName, body.voiceGender);
          const style =
            body.voiceGender === 'male'
              ? 'Friendly, polite, clear Lao cafe cashier speaking naturally'
              : 'Warm, friendly, cheerful Lao cafe cashier speaking naturally';

          const interaction = await audioAi.interactions.create({
            model: 'gemini-3.8-flash-lite-tts',
            input: [
              {
                type: 'text',
                text,
                annotations: [{ type: 'speech_metadata', style }],
              },
            ],
            response_format: { type: 'audio' },
            generation_config: {
              speech_config: [{ voice }],
            },
            store: false,
          });

          const audio = interaction.output_audio;
          if (audio?.data) {
            sendJson(res, 200, {
              audioBase64: audio.data,
              mimeType: audio.mime_type || 'audio/wav',
            });
            return true;
          }
        } catch (geminiErr) {
          // Fall through cleanly to free key-less TTS audio below so voice reply still speaks
          if (!isQuotaError(geminiErr)) {
            console.warn('[voice-tts] Gemini TTS fallback:', extractSafeErrorMessage(geminiErr));
          }
        }
      }

      const freeMp3 = await synthesizeFreeGoogleTtsMp3(text);
      if (!freeMp3) {
        sendJson(res, 502, { error: 'No audio returned by free TTS' });
        return true;
      }
      sendJson(res, 200, {
        audioBase64: freeMp3,
        mimeType: 'audio/mpeg',
        freeFallback: true,
      });
    } catch (err) {
      sendJson(res, 500, {
        error: extractSafeErrorMessage(err),
      });
    }
    return true;
  }

  if (pathname === '/api/verify-slip' && method === 'POST') {
    if (!process.env.GEMINI_API_KEY) {
      sendJson(res, 503, { error: 'GEMINI_API_KEY is not configured on the server.' });
      return true;
    }
    try {
      const body = await readJsonBody(req);
      const imageBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64 : '';
      const mimeType = typeof body.mimeType === 'string' ? body.mimeType : 'image/jpeg';
      const expectedAmount = Number(body.expectedAmountLak || 0);
      if (!imageBase64) {
        sendJson(res, 400, { error: 'Missing bank slip image' });
        return true;
      }

      const interaction = await ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        input: [
          {
            type: 'image',
            mime_type: mimeType,
            data: imageBase64,
          },
          {
            type: 'text',
            text: `Verify this bank transfer slip (BCEL One, LDB, JDB, Phongsavanh, Thai QR, etc.). Expected payable total: ${expectedAmount} LAK. Extract the transferred amount, currency, bank name, reference ID, transfer date/time, receiver name, and whether it looks like a valid completed transfer matching the expected amount.`,
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              isValidSlip: { type: 'boolean' },
              amount: { type: 'number' },
              currency: { type: 'string' },
              bankName: { type: 'string' },
              reference: { type: 'string' },
              transferTime: { type: 'string' },
              receiverName: { type: 'string' },
              matchesExpected: { type: 'boolean' },
              summaryLo: { type: 'string' },
            },
            required: ['isValidSlip', 'amount', 'currency', 'matchesExpected', 'summaryLo'],
          },
        },
        store: false,
      });

      const parsed = JSON.parse((interaction.output_text || '{}').trim());
      sendJson(res, 200, parsed);
    } catch (err) {
      const quota = isQuotaError(err);
      sendJson(res, quota ? 429 : 500, {
        error: extractSafeErrorMessage(err),
        quotaExhausted: quota,
        cooldownSec: quota ? 20 : 0,
      });
    }
    return true;
  }

  return false;
}

/**
 * Attaches the Gemini Live API WebSocket bridge on /api/voice-live using `noServer: true`
 * so Vite HMR and other upgrades are unaffected.
 */
export function attachGeminiLiveWs(httpServer) {
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (req, socket, head) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      if (url.pathname !== '/api/voice-live') return;
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } catch {
      // ignore non-voice upgrades
    }
  });

  wss.on('connection', (clientWs) => {
    let session = null;
    let closed = false;
    let connecting = false;

    const safeSend = (obj) => {
      if (closed || clientWs.readyState !== WebSocket.OPEN) return;
      try {
        clientWs.send(JSON.stringify(obj));
      } catch {
        // ignore closed socket
      }
    };

    const cleanupSession = () => {
      if (session) {
        try {
          session.close();
        } catch {
          // ignore
        }
        session = null;
      }
    };

    clientWs.on('close', () => {
      closed = true;
      cleanupSession();
    });

    clientWs.on('message', async (raw) => {
      if (closed) return;
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      if (msg.type === 'start') {
        if (!process.env.GEMINI_API_KEY) {
          safeSend({ type: 'error', code: 503, message: 'GEMINI_API_KEY missing on server' });
          return;
        }
        if (connecting) return;
        connecting = true;
        cleanupSession();

        const ctx = msg.context || {};
        const voiceName = sanitizeVoiceName(msg.voiceName, msg.voiceGender);
        const systemInstruction = buildCounterSystemInstruction(ctx);
        const functionDeclarations = buildCounterFunctionDeclarations();

        try {
          session = await liveAi.live.connect({
            model: 'gemini-4-live',
            config: {
              responseModalities: [Modality.AUDIO],
              speechConfig: {
                voiceConfig: { prebuiltVoiceConfig: { voiceName } },
              },
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              systemInstruction,
              tools: [{ functionDeclarations }],
            },
            callbacks: {
              onopen: () => {
                safeSend({ type: 'ready', voiceName });
              },
              onmessage: (message) => {
                const content = message.serverContent;
                if (content?.inputTranscription?.text) {
                  safeSend({ type: 'inputTranscript', text: content.inputTranscription.text });
                }
                if (content?.outputTranscription?.text) {
                  safeSend({ type: 'outputTranscript', text: content.outputTranscription.text });
                }
                if (content?.interrupted) {
                  safeSend({ type: 'interrupted' });
                }
                for (const part of content?.modelTurn?.parts ?? []) {
                  if (part.inlineData?.data) {
                    safeSend({ type: 'audio', data: part.inlineData.data });
                  }
                }
                if (content?.turnComplete) {
                  safeSend({ type: 'turnComplete' });
                }
                for (const call of message.toolCall?.functionCalls ?? []) {
                  safeSend({
                    type: 'toolCall',
                    id: call.id,
                    name: call.name,
                    args: call.args || {},
                  });
                }
              },
              onerror: (err) => {
                const quota = isQuotaError(err);
                safeSend({
                  type: 'error',
                  code: quota ? 429 : 500,
                  quotaExhausted: quota,
                  cooldownSec: quota ? 20 : 0,
                  message: extractSafeErrorMessage(err),
                });
              },
              onclose: (ev) => {
                const reason = String(ev?.reason || '');
                const quota = isQuotaError(reason);
                safeSend({
                  type: 'closed',
                  code: ev?.code || 1000,
                  quotaExhausted: quota,
                  cooldownSec: quota ? 20 : 0,
                  reason: reason.slice(0, 200),
                });
                session = null;
              },
            },
          });
        } catch (err) {
          const quota = isQuotaError(err);
          safeSend({
            type: 'error',
            code: quota ? 429 : 500,
            quotaExhausted: quota,
            cooldownSec: quota ? 20 : 0,
            message: extractSafeErrorMessage(err),
          });
        } finally {
          connecting = false;
        }
        return;
      }

      if (!session) return;

      if (msg.type === 'audio' && typeof msg.data === 'string' && msg.data.length > 0) {
        try {
          session.sendRealtimeInput({
            audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
          });
        } catch {
          // ignore if session closing
        }
      } else if (msg.type === 'audioStreamEnd') {
        try {
          session.sendRealtimeInput({ audioStreamEnd: true });
        } catch {
          // ignore if session closing
        }
      } else if (msg.type === 'text' && typeof msg.text === 'string' && msg.text.trim()) {
        try {
          session.sendRealtimeInput({ text: msg.text.trim() });
        } catch {
          // ignore
        }
      } else if (msg.type === 'context' && msg.context) {
        try {
          if (typeof session.sendContextUpdate === 'function') {
            session.sendContextUpdate({
              systemInstruction: buildCounterSystemInstruction(msg.context),
            });
          }
        } catch {
          // ignore
        }
      } else if (msg.type === 'toolResponse' && Array.isArray(msg.responses)) {
        try {
          session.sendToolResponse({
            functionResponses: msg.responses.map((r) => ({
              id: r.id,
              name: r.name,
              response: r.response || { ok: true },
            })),
          });
        } catch {
          // ignore
        }
      } else if (msg.type === 'stop') {
        cleanupSession();
      }
    });
  });

  return wss;
}
