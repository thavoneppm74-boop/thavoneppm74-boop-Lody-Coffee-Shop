const LAO_TO_EN_PHRASES: Array<[string, string]> = [
  ['ກາເຟເຢັນ', 'Iced Coffee'],
  ['ກາເຟຮ້ອນ', 'Hot Coffee'],
  ['ກາເຟດຳ', 'Black Coffee'],
  ['ລາເຕ້ເຢັນ', 'Iced Latte'],
  ['ລາເຕ້ຮ້ອນ', 'Hot Latte'],
  ['ອາເມຣິກາໂນ່ເຢັນ', 'Iced Americano'],
  ['ອາເມຣິກາໂນ່', 'Americano'],
  ['ຄາປູຊິໂນ່', 'Cappuccino'],
  ['ມັອກຄ່າ', 'Mocha'],
  ['ມັດຊະລາເຕ້', 'Matcha Latte'],
  ['ມັດຊະ', 'Matcha'],
  ['ຊາຂຽວ', 'Green Tea'],
  ['ຊາໄທ', 'Thai Tea'],
  ['ຊານົມ', 'Milk Tea'],
  ['ຄົວຊອງ', 'Croissant'],
  ['ເຄັກ', 'Cake'],
  ['ນ້ຳດື່ມ', 'Drinking Water'],
  ['ເຂົ້າຜັດ', 'Fried Rice'],
  ['ຜັດກະເພົາ', 'Basil Stir-Fry'],
  ['ນົມສົດ', 'Fresh Milk'],
  ['ນົມຂຸ້ນ', 'Condensed Milk'],
  ['ນ້ຳຕານ', 'Sugar'],
  ['ນ້ຳກ້ອນ', 'Ice'],
  ['ເມັດກາເຟ', 'Coffee Beans'],
];

export function autoSuggestEnFromLo(loText: string): string {
  const trimmed = loText.trim();
  if (!trimmed) return '';
  for (const [lo, en] of LAO_TO_EN_PHRASES) {
    if (trimmed === lo) return en;
  }
  let out = trimmed;
  let replaced = false;
  for (const [lo, en] of LAO_TO_EN_PHRASES) {
    if (out.includes(lo)) {
      out = out.split(lo).join(en);
      replaced = true;
    }
  }
  if (replaced) return out.replace(/\s+/g, ' ').trim();
  return trimmed;
}

export function syncEnFromLo(prevLo: string, nextLo: string, curEn: string): string {
  const trimmedCur = curEn.trim();
  const prevTrimmed = prevLo.trim();
  const prevAuto = autoSuggestEnFromLo(prevTrimmed);
  const nextAuto = autoSuggestEnFromLo(nextLo);

  if (!trimmedCur || trimmedCur === prevTrimmed || trimmedCur === prevAuto) {
    return nextAuto;
  }
  return curEn;
}
