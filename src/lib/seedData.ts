import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { generateUpiQrDataUrl } from './media';
import { CategorySlug, DEFAULT_CATEGORIES, DEFAULT_SUPPORT_EMAIL } from '../types';

interface StarterProductSeed {
  id: string;
  title: string;
  description: string;
  price: number;
  sizes: string[];
  category: CategorySlug;
  subcategory: string;
  thumbnail: string;
  featured: boolean;
}

const STARTER_PRODUCTS: StarterProductSeed[] = [
  {
    id: 'mzn_men_linen_blazer',
    title: 'Tailored Charcoal Linen Blazer & Sage Shirt',
    description:
      'Breathable woven linen blazer crafted in a sharp contemporary silhouette. Finished with matte horn buttons, soft half-canvas lining, and clean welt pockets for festive dinners or smart-casual office wear.',
    price: 3499,
    sizes: ['38', '40', '42', '44'],
    category: 'MEN',
    subcategory: 'Jackets',
    thumbnail: '/src/assets/images/cat_men_apparel_1798548125720.jpg',
    featured: true,
  },
  {
    id: 'mzn_women_rose_kurta',
    title: 'Dusty Rose Chanderi Silk Kurta & Organza Dupatta',
    description:
      'Luminous Chanderi silk straight kurta adorned with delicate tonal mirror-work embroidery along the scalloped neckline, paired with matching cigarette trousers and a sheer embroidered organza dupatta.',
    price: 2799,
    sizes: ['XS', 'S', 'M', 'L', 'XL'],
    category: 'WOMEN',
    subcategory: 'Kurtis',
    thumbnail: '/src/assets/images/cat_women_ethnic_1798548127594.jpg',
    featured: true,
  },
  {
    id: 'mzn_women_gold_saree',
    title: 'Rose Gold Handloom Tissue Silk Saree',
    description:
      'Lustrous woven rose-gold tissue silk saree finished with an heirloom antique-zari border. Lightweight drape suited for weddings, receptions, and celebratory gatherings. Includes an unstitched matching blouse piece.',
    price: 4999,
    sizes: ['Free Size'],
    category: 'WOMEN',
    subcategory: 'Sarees',
    thumbnail: '/src/assets/images/hero_festive_fashion_1798548123207.jpg',
    featured: true,
  },
  {
    id: 'mzn_men_ivory_bandhgala',
    title: 'Ivory Textured Linen Bandhgala Set',
    description:
      'Classic mandarin-collar bandhgala jacket tailored from fine ivory jacquard linen, matched with crisp pleated cream trousers. Designed for understated elegance at weddings and festive evenings.',
    price: 5499,
    sizes: ['38', '40', '42', '44'],
    category: 'MEN',
    subcategory: 'Ethnic Wear',
    thumbnail: '/src/assets/images/hero_festive_fashion_1798548123207.jpg',
    featured: true,
  },
  {
    id: 'mzn_genz_chore_jacket',
    title: 'Ecru Heavyweight Cotton Chore Jacket',
    description:
      'Relaxed drop-shoulder utility jacket in 380 GSM brushed organic cotton twill. Features four patch pockets, tonal corozo buttons, and clean contrast topstitching made for effortless layering.',
    price: 2199,
    sizes: ['S', 'M', 'L', 'XL'],
    category: 'GENZ',
    subcategory: 'Streetwear',
    thumbnail: '/src/assets/images/hero_urban_genz_1798548125740.jpg',
    featured: true,
  },
  {
    id: 'mzn_men_leather_sneakers',
    title: 'Minimalist White Full-Grain Leather Sneakers',
    description:
      'Low-profile court sneakers handcrafted from smooth matte white leather with a cushioned Ortholite footbed and stitched rubber cupsole. Pairs seamlessly with tailored trousers and raw denim.',
    price: 2499,
    sizes: ['UK 7', 'UK 8', 'UK 9', 'UK 10'],
    category: 'MEN',
    subcategory: 'Footwear',
    thumbnail: '/src/assets/images/cat_kids_footwear_1798548128288.jpg',
    featured: false,
  },
  {
    id: 'mzn_women_saddle_bag',
    title: 'Structured Tan Pebbled Leather Crossbody Bag',
    description:
      'Compact everyday crossbody crafted from rich cognac pebbled vegan leather with brushed gold clasp closure, adjustable shoulder strap, and organized suedette interior compartments.',
    price: 1899,
    sizes: ['One Size'],
    category: 'WOMEN',
    subcategory: 'Handbags',
    thumbnail: '/src/assets/images/cat_kids_footwear_1798548128288.jpg',
    featured: true,
  },
  {
    id: 'mzn_beauty_botanical_perfume',
    title: 'Aethel Botanical Eau de Parfum — 100ml',
    description:
      'Warm woody-amber fine fragrance balancing crushed cardamom, smoked vetiver, white cedar, and subtle neroli blossom. Bottled in UV-protective amber glass with a turned ash-wood cap.',
    price: 1599,
    sizes: ['50ml', '100ml'],
    category: 'BEAUTY',
    subcategory: 'Perfumes',
    thumbnail: '/src/assets/images/cat_beauty_home_1798548126780.jpg',
    featured: false,
  },
  {
    id: 'mzn_home_stone_linen',
    title: 'Stone Washed Cotton Bedsheet & Ceramic Decor Set',
    description:
      'Breathable 300-thread-count pure cotton bedding in calm slate-gray paired with two matching pillow covers. Pre-washed for a relaxed, airy drape that softens with every wash.',
    price: 1999,
    sizes: ['Double', 'Queen', 'King'],
    category: 'HOME',
    subcategory: 'Bedsheets',
    thumbnail: '/src/assets/images/cat_beauty_home_1798548126780.jpg',
    featured: false,
  },
  {
    id: 'mzn_kids_court_sneakers',
    title: 'Junior Everyday Soft-Sole White Sneakers',
    description:
      'Lightweight flexible sneakers designed for active kids, featuring breathable cotton lining, padded ankle collars, and non-marking grip soles for school and weekend wear.',
    price: 1199,
    sizes: ['UK 1', 'UK 2', 'UK 3', 'UK 4'],
    category: 'KIDS',
    subcategory: 'Kids Footwear',
    thumbnail: '/src/assets/images/cat_kids_footwear_1798548128288.jpg',
    featured: false,
  },
];

export async function seedStarterCatalog(adminUid: string): Promise<number> {
  const batch = writeBatch(db);

  // Store settings (official support email ONLY, no phone numbers)
  batch.set(doc(db, 'store_settings', 'general'), {
    supportEmail: DEFAULT_SUPPORT_EMAIL,
    adminOnline: true,
    updatedAt: serverTimestamp(),
  });

  // Categories
  DEFAULT_CATEGORIES.forEach((cat, idx) => {
    batch.set(doc(db, 'categories', cat.slug), {
      name: cat.name,
      slug: cat.slug,
      subcategories: cat.subcategories,
      displayOrder: idx,
      active: true,
      updatedAt: serverTimestamp(),
    });
  });

  // Homepage banners
  batch.set(doc(db, 'banners', 'banner_festive_2026'), {
    title: 'The Festive Heritage Edit',
    subtitle: 'Handloom tissue sarees, tailored ivory bandhgalas, and modern silhouettes crafted for celebrations.',
    ctaLabel: 'Explore Collection',
    targetCategory: 'WOMEN',
    imageUrl: '/src/assets/images/hero_festive_fashion_1798548123207.jpg',
    displayOrder: 0,
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'banners', 'banner_genz_2026'), {
    title: 'Modern Utility & Streetwear',
    subtitle: 'Heavyweight cotton chore jackets, raw indigo denim, and minimal leather court sneakers.',
    ctaLabel: 'Shop GenZ',
    targetCategory: 'GENZ',
    imageUrl: '/src/assets/images/hero_urban_genz_1798548125740.jpg',
    displayOrder: 1,
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Generate a UNIQUE scannable UPI QR code for each product
  for (const item of STARTER_PRODUCTS) {
    const qrImageData = await generateUpiQrDataUrl({
      productId: item.id,
      productTitle: item.title,
      amount: item.price,
    });

    batch.set(doc(db, 'products', item.id), {
      title: item.title,
      description: item.description,
      price: item.price,
      sizes: item.sizes,
      category: item.category,
      subcategory: item.subcategory,
      thumbnail: item.thumbnail,
      imageRefs: [item.thumbnail],
      qrProductId: item.id,
      active: true,
      featured: item.featured,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'product_qrs', item.id), {
      productId: item.id,
      qrImageData,
      updatedBy: adminUid,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return STARTER_PRODUCTS.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'products');
  }
}
