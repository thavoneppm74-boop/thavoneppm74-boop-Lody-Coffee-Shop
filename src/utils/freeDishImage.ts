import { StationType } from '../types/cafe';

interface DishVisualTheme {
  bg1: string;
  bg2: string;
  accent: string;
  bowlColor: string;
  badge: string;
  artType: 'coffee' | 'tea' | 'smoothie' | 'noodle' | 'rice' | 'grill' | 'bakery' | 'salad';
}

function pickTheme(nameLo: string, nameEn: string, station: StationType): DishVisualTheme {
  const s = `${nameLo} ${nameEn}`.toLowerCase();

  if (s.includes('ເຝີ') || s.includes('pho') || s.includes('ໝີ່') || s.includes('ເຂົ້າປຽກ') || s.includes('ເຂົ້າຊອຍ') || s.includes('noodle') || s.includes('ramen')) {
    return {
      bg1: '#7C2D12',
      bg2: '#EA580C',
      accent: '#FED7AA',
      bowlColor: '#FFF7ED',
      badge: 'NOODLE',
      artType: 'noodle',
    };
  }
  if (s.includes('ຕຳ') || s.includes('ຍຳ') || s.includes('ສະຫຼັດ') || s.includes('salad') || s.includes('papaya')) {
    return {
      bg1: '#14532D',
      bg2: '#15803D',
      accent: '#FCA5A5',
      bowlColor: '#FEFCE8',
      badge: 'FRESH',
      artType: 'salad',
    };
  }
  if (s.includes('ປິ້ງ') || s.includes('ທອດ') || s.includes('ຊີ້ນ') || s.includes('grill') || s.includes('bbq') || s.includes('steak')) {
    return {
      bg1: '#451A03',
      bg2: '#B45309',
      accent: '#FDE68A',
      bowlColor: '#FFFBEB',
      badge: 'GRILL',
      artType: 'grill',
    };
  }
  if (s.includes('ເຂົ້າ') || s.includes('rice') || s.includes('ກະເພົາ') || s.includes('basil') || station === 'kitchen') {
    return {
      bg1: '#854D0E',
      bg2: '#D97706',
      accent: '#FEF08A',
      bowlColor: '#FFFFFF',
      badge: 'KITCHEN',
      artType: 'rice',
    };
  }
  if (s.includes('ມັດຊະ') || s.includes('ຊາ') || s.includes('tea') || s.includes('matcha')) {
    return {
      bg1: '#064E3B',
      bg2: '#059669',
      accent: '#A7F3D0',
      bowlColor: '#ECFDF5',
      badge: 'TEA',
      artType: 'tea',
    };
  }
  if (s.includes('ປັ່ນ') || s.includes('ນ້ຳ') || s.includes('smoothie') || s.includes('juice') || s.includes('soda')) {
    return {
      bg1: '#831843',
      bg2: '#DB2777',
      accent: '#FBCFE8',
      bowlColor: '#FDF2F8',
      badge: 'DRINK',
      artType: 'smoothie',
    };
  }
  if (s.includes('ເຄັກ') || s.includes('ຂະໜົມ') || s.includes('ຄົວຊອງ') || s.includes('cake') || s.includes('croissant') || s.includes('toast') || station === 'dessert') {
    return {
      bg1: '#78350F',
      bg2: '#C2410C',
      accent: '#FDE68A',
      bowlColor: '#FFFBEB',
      badge: 'BAKERY',
      artType: 'bakery',
    };
  }
  return {
    bg1: '#3E2723',
    bg2: '#8D5524',
    accent: '#F5DEB3',
    bowlColor: '#FFFDF8',
    badge: 'CAFE',
    artType: 'coffee',
  };
}

function drawDishArt(ctx: CanvasRenderingContext2D, theme: DishVisualTheme) {
  ctx.save();
  ctx.translate(160, 128);

  // Plate / Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.beginPath();
  ctx.ellipse(4, 10, 74, 54, 0, 0, Math.PI * 2);
  ctx.fill();

  if (theme.artType === 'coffee' || theme.artType === 'tea' || theme.artType === 'smoothie') {
    // Tall iced cup or ceramic mug
    ctx.fillStyle = theme.bowlColor;
    ctx.beginPath();
    ctx.roundRect(-36, -54, 72, 92, [10, 10, 22, 22]);
    ctx.fill();

    // Drink liquid fill
    ctx.fillStyle =
      theme.artType === 'tea' ? '#10B981' : theme.artType === 'smoothie' ? '#F472B6' : '#6F4E37';
    ctx.beginPath();
    ctx.roundRect(-30, -34, 60, 66, [6, 6, 18, 18]);
    ctx.fill();

    // Ice cubes / foam crema
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.fillRect(-20, -30, 16, 14);
    ctx.fillRect(4, -26, 15, 14);

    // Straw
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(8, -22);
    ctx.lineTo(26, -72);
    ctx.stroke();
  } else {
    // Serving bowl / plate
    ctx.fillStyle = theme.bowlColor;
    ctx.beginPath();
    ctx.arc(0, 0, 68, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(0,0,0,0.08)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 56, 0, Math.PI * 2);
    ctx.stroke();

    if (theme.artType === 'noodle') {
      // Rich broth + wavy noodles + herbs
      ctx.fillStyle = '#D97706';
      ctx.beginPath();
      ctx.arc(0, 2, 52, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FEF3C7';
      ctx.lineWidth = 4;
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(-36, i * 11);
        ctx.bezierCurveTo(-12, i * 11 - 10, 12, i * 11 + 10, 36, i * 11);
        ctx.stroke();
      }
      ctx.fillStyle = '#16A34A';
      ctx.beginPath();
      ctx.arc(-16, -14, 7, 0, Math.PI * 2);
      ctx.arc(14, 16, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#B91C1C';
      ctx.beginPath();
      ctx.arc(16, -12, 8, 0, Math.PI * 2);
      ctx.fill();
    } else if (theme.artType === 'bakery') {
      ctx.fillStyle = '#D97706';
      ctx.beginPath();
      ctx.ellipse(0, 4, 46, 28, -0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#F59E0B';
      ctx.beginPath();
      ctx.ellipse(0, 0, 32, 20, -0.15, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Savory dish rice / grill / salad
      ctx.fillStyle = theme.artType === 'salad' ? '#22C55E' : '#FDE68A';
      ctx.beginPath();
      ctx.arc(-10, -4, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = theme.artType === 'grill' ? '#9A3412' : '#B45309';
      ctx.beginPath();
      ctx.ellipse(18, 10, 24, 16, 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#DC2626';
      ctx.beginPath();
      ctx.arc(-22, 18, 7, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/**
 * Generates a crisp, appetizing menu thumbnail as a compressed JPEG data URL (100% free & offline).
 */
export function generateFreeDishImageUrl(
  nameLo: string,
  nameEn: string,
  station: StationType,
  priceLak?: number
): string {
  if (typeof document === 'undefined') return '';
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 240;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    const theme = pickTheme(nameLo, nameEn, station);
    const grad = ctx.createLinearGradient(0, 0, 320, 240);
    grad.addColorStop(0, theme.bg1);
    grad.addColorStop(1, theme.bg2);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 320, 240);

    // Soft radial highlight
    const rad = ctx.createRadialGradient(160, 105, 10, 160, 115, 145);
    rad.addColorStop(0, 'rgba(255,255,255,0.22)');
    rad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, 320, 240);

    drawDishArt(ctx, theme);

    // Top-left category badge
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.roundRect(12, 12, 74, 22, 8);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(theme.badge, 49, 23);

    // Bottom title ribbon
    ctx.fillStyle = 'rgba(15,23,42,0.72)';
    ctx.fillRect(0, 194, 320, 46);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const title = (nameLo || nameEn || 'Menu').slice(0, 24);
    ctx.fillText(title, 14, 217);

    if (priceLak && priceLak > 0) {
      ctx.fillStyle = '#FCD34D';
      ctx.font = 'bold 14px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`${priceLak.toLocaleString()}₭`, 306, 217);
    }

    return canvas.toDataURL('image/jpeg', 0.82);
  } catch {
    return '';
  }
}
