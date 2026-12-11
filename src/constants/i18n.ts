import { LanguageCode, ModuleKey, StaffRole, StationType } from '../types/cafe';

export function tr(language: LanguageCode, lo: string, en: string): string {
  return language === 'lo' ? lo : en;
}

export const LABELS: Record<
  LanguageCode,
  {
    dailyOps: string;
    management: string;
    storefrontBtn: string;
    signOut: string;
    searchPlaceholder: string;
  }
> = {
  lo: {
    dailyOps: 'ການດຳເນີນງານປະຈຳວັນ',
    management: 'ການບໍລິຫານ & ການເງິນ',
    storefrontBtn: 'ໜ້າຮ້ານອອນລາຍ',
    signOut: 'ອອກຈາກລະບົບ',
    searchPlaceholder: 'ຄົ້ນຫາເມນູ ຫຼື SKU...',
  },
  en: {
    dailyOps: 'Daily Operations',
    management: 'Management & Finance',
    storefrontBtn: 'Online Storefront',
    signOut: 'Sign Out',
    searchPlaceholder: 'Search menu or SKU...',
  },
};

export const MODULE_LABELS: Record<ModuleKey, { lo: string; en: string }> = {
  dashboard: { lo: 'ພາບລວມ & ລາຍງານ', en: 'Dashboard & Reports' },
  pos: { lo: 'ໜ້າຂາຍ POS', en: 'Point of Sale' },
  tables: { lo: 'ຈັດການໂຕະ & ຈອງ', en: 'Tables & Floor' },
  kds: { lo: 'ໜ້າຈໍຄົວ & ບາ KDS', en: 'Kitchen & Bar KDS' },
  menu: { lo: 'ເມນູ & ຕົວເລືອກ', en: 'Menu & Modifiers' },
  recipes: { lo: 'ຄູ່ມືສູດ & ປຸງແຕ່ງ', en: 'Recipes & Prep' },
  inventory: { lo: 'ຄັງວັດຖຸດິບ', en: 'Inventory' },
  members: { lo: 'ສະມາຊິກ & ຄະແນນ', en: 'Members & Loyalty' },
  finance: { lo: 'ການເງິນ & ກະເງິນສົດ', en: 'Finance & Shifts' },
  employees: { lo: 'ພະນັກງານ & ສິດທິ', en: 'Staff & RBAC' },
  online_orders: { lo: 'ອໍເດີອອນລາຍ', en: 'Online Orders' },
  settings: { lo: 'ຕັ້ງຄ່າລະບົບ', en: 'Settings' },
};

export const ROLE_LABELS: Record<StaffRole, { lo: string; en: string }> = {
  owner: { lo: 'ເຈົ້າຂອງຮ້ານ (Owner)', en: 'Owner' },
  manager: { lo: 'ຜູ້ຈັດການ (Manager)', en: 'Manager' },
  cashier: { lo: 'ແຄັດເຊຍ (Cashier)', en: 'Cashier' },
  kitchen: { lo: 'ພໍ່ຄົວ (Kitchen)', en: 'Kitchen' },
  barista: { lo: 'ບາຣິສຕ້າ (Barista)', en: 'Barista' },
  store: { lo: 'ຄັງສິນຄ້າ (Store)', en: 'Storekeeper' },
};

export const STATION_LABELS: Record<StationType, { lo: string; en: string }> = {
  kitchen: { lo: 'ຄົວອາຫານ', en: 'Kitchen' },
  bar: { lo: 'ບາກາເຟ & ເຄື່ອງດື່ມ', en: 'Coffee Bar' },
  dessert: { lo: 'ຂອງຫວານ & ເຄັກ', en: 'Dessert & Bakery' },
};
