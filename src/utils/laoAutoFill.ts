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
  ['ຂະໜາດຈອກ', 'Cup Size'],
  ['ຂະໜາດ', 'Size'],
  ['ນ້ອຍ (S)', 'Small (S)'],
  ['ກາງ (M)', 'Medium (M)'],
  ['ໃຫຍ່ (L)', 'Large (L)'],
  ['ນ້ອຍ', 'Small'],
  ['ກາງ', 'Medium'],
  ['ໃຫຍ່', 'Large'],
  ['ລະດັບຄວາມຫວານ', 'Sweetness'],
  ['ຄວາມຫວານ', 'Sweetness'],
  ['ບໍ່ຫວານ 0%', '0% No Sugar'],
  ['ບໍ່ຫວານ', 'No Sugar'],
  ['ຫວານໜ້ອຍ 25%', '25% Less Sweet'],
  ['ຫວານໜ້ອຍ', 'Less Sweet'],
  ['ຫວານກາງ 50%', '50% Half Sweet'],
  ['ຫວານກາງ', 'Half Sweet'],
  ['ຫວານປົກກະຕິ 100%', '100% Normal'],
  ['ຫວານປົກກະຕິ', 'Normal Sweet'],
  ['ຫວານຫຼາຍ', 'Extra Sweet'],
  ['ລະດັບຄວາມເພັດ', 'Spice Level'],
  ['ຄວາມເພັດ', 'Spice Level'],
  ['ບໍ່ເພັດ', 'No Spice'],
  ['ເພັດໜ້ອຍ', 'Mild Spice'],
  ['ເພັດກາງ', 'Medium Spice'],
  ['ເພັດຫຼາຍ', 'Very Spicy'],
  ['ເພີ່ມພິເສດ', 'Add-ons / Extras'],
  ['ເພີ່ມຊັອດກາເຟ', 'Extra Espresso Shot'],
  ['ເພີ່ມໄຂ່ມຸກ', 'Boba Pearls'],
  ['ວິບຄຣີມ', 'Whipped Cream'],
  ['ນ້ຳກ້ອນໜ້ອຍ', 'Less Ice'],
  ['ນ້ຳກ້ອນປົກກະຕິ', 'Normal Ice'],
  ['ແຍກນ້ຳກ້ອນ', 'Separate Ice'],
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
