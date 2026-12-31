import { Timestamp } from 'firebase/firestore';

export type CategorySlug = 'MEN' | 'WOMEN' | 'KIDS' | 'HOME' | 'BEAUTY' | 'GENZ';

export type OrderStatus =
  | 'Payment Verification Pending'
  | 'Payment Verified'
  | 'Order Confirmed'
  | 'Processing'
  | 'Shipped'
  | 'Out for Delivery'
  | 'Delivered'
  | 'Payment Rejected'
  | 'Cancelled'
  | 'Return Requested'
  | 'Return Approved'
  | 'Refund Processing'
  | 'Refunded';

export const ALL_ORDER_STATUSES: OrderStatus[] = [
  'Payment Verification Pending',
  'Payment Verified',
  'Order Confirmed',
  'Processing',
  'Shipped',
  'Out for Delivery',
  'Delivered',
  'Payment Rejected',
  'Cancelled',
  'Return Requested',
  'Return Approved',
  'Refund Processing',
  'Refunded',
];

export const RETURN_REASONS = [
  'Wrong Product Received',
  'Damaged Product',
  'Defective Product',
  'Size Issue',
  'Different from Description',
  'Other',
] as const;

export type ReturnReason = (typeof RETURN_REASONS)[number];

export type ReturnStatus = 'Return Requested' | 'Return Approved' | 'Return Rejected' | 'Product Received';
export type RefundStatus = 'Refund Requested' | 'Refund Approved' | 'Refund Processing' | 'Refund Completed' | 'Refund Rejected';

export const DEFAULT_SUPPORT_EMAIL = 'support@myntrazon.in';

export const DEFAULT_CATEGORIES: {
  slug: CategorySlug;
  name: string;
  tagline: string;
  image: string;
  subcategories: string[];
}[] = [
  {
    slug: 'MEN',
    name: 'Men',
    tagline: 'Tailored linens, heritage ethnic wear & footwear',
    image: '/src/assets/images/cat_men_apparel_1798548125720.jpg',
    subcategories: ['T-Shirts', 'Shirts', 'Jeans', 'Trousers', 'Jackets', 'Ethnic Wear', 'Footwear', 'Accessories'],
  },
  {
    slug: 'WOMEN',
    name: 'Women',
    tagline: 'Chanderi drapes, festive kurtis & leather bags',
    image: '/src/assets/images/cat_women_ethnic_1798548127594.jpg',
    subcategories: ['Sarees', 'Suits', 'Kurtis', 'Dresses', 'Tops', 'Jeans', 'Handbags', 'Footwear', 'Jewellery'],
  },
  {
    slug: 'KIDS',
    name: 'Kids',
    tagline: 'Soft cottons and everyday play essentials',
    image: '/src/assets/images/cat_kids_footwear_1798548128288.jpg',
    subcategories: ['Boys Clothing', 'Girls Clothing', 'Baby Clothing', 'Kids Footwear'],
  },
  {
    slug: 'HOME',
    name: 'Home',
    tagline: 'Ceramic accents, stone linens & kitchencraft',
    image: '/src/assets/images/cat_beauty_home_1798548126780.jpg',
    subcategories: ['Home Decor', 'Bedsheets', 'Kitchen Accessories', 'Home Furnishing'],
  },
  {
    slug: 'BEAUTY',
    name: 'Beauty',
    tagline: 'Botanical skincare, fine perfumes & colour',
    image: '/src/assets/images/cat_beauty_home_1798548126780.jpg',
    subcategories: ['Makeup', 'Skincare', 'Haircare', 'Perfumes'],
  },
  {
    slug: 'GENZ',
    name: 'GenZ',
    tagline: 'Oversized silhouettes, raw denim & street drops',
    image: '/src/assets/images/hero_urban_genz_1798548125740.jpg',
    subcategories: ['Streetwear', 'Co-ords', 'Oversized Tees', 'Sneakers'],
  },
];

export interface CategoryTileDoc {
  id: string;
  name: string;
  discountText: string;
  imageUrl: string;
  targetCategory: CategorySlug | 'ALL';
  targetSubcategory: string;
  displayOrder: number;
  active: boolean;
  updatedAt?: Timestamp | null;
}

export const DEFAULT_PROMO_STRIP_MESSAGES: string[] = [
  'Special Shopping Offers — Verified Direct UPI Payments Only',
  'New Collection Arrivals Across Ethnic, Casual & Streetwear',
  'Exclusive Online Deals · Free Shipping on Eligible Orders',
];

export const DEFAULT_CATEGORY_TILES: Omit<CategoryTileDoc, 'updatedAt'>[] = [
  { id: 'tile_ethnic_wear', name: 'Ethnic Wear', discountText: '50-80% OFF', imageUrl: '/src/assets/images/cat_women_ethnic_1798548127594.jpg', targetCategory: 'WOMEN', targetSubcategory: 'Sarees', displayOrder: 0, active: true },
  { id: 'tile_casual_wear', name: 'Casual Wear', discountText: '40-80% OFF', imageUrl: '/src/assets/images/cat_men_apparel_1798548125720.jpg', targetCategory: 'MEN', targetSubcategory: 'Shirts', displayOrder: 1, active: true },
  { id: 'tile_mens_wear', name: "Men's Wear", discountText: '40–80% OFF', imageUrl: '/src/assets/images/cat_mens_wear_1798553136064.jpg', targetCategory: 'MEN', targetSubcategory: '', displayOrder: 2, active: true },
  { id: 'tile_womens_activewear', name: "Women's Activewear", discountText: '30-70% OFF', imageUrl: '/src/assets/images/cat_activewear_sport_1798550617940.jpg', targetCategory: 'WOMEN', targetSubcategory: 'Tops', displayOrder: 3, active: true },
  { id: 'tile_western_wear', name: 'Western Wear', discountText: '40-80% OFF', imageUrl: '/src/assets/images/cat_western_dress_1798550616894.jpg', targetCategory: 'WOMEN', targetSubcategory: 'Dresses', displayOrder: 4, active: true },
  { id: 'tile_sportswear', name: 'Sportswear', discountText: '30-80% OFF', imageUrl: '/src/assets/images/cat_mens_activewear_1798550636066.jpg', targetCategory: 'GENZ', targetSubcategory: 'Streetwear', displayOrder: 5, active: true },
  { id: 'tile_loungewear', name: 'Loungewear', discountText: '30-60% OFF', imageUrl: '/src/assets/images/cat_lounge_sleepwear_1798550636416.jpg', targetCategory: 'WOMEN', targetSubcategory: 'Tops', displayOrder: 6, active: true },
  { id: 'tile_watches', name: 'Watches', discountText: 'UP TO 80% OFF', imageUrl: '/src/assets/images/cat_watches_eyewear_1798550619161.jpg', targetCategory: 'MEN', targetSubcategory: 'Accessories', displayOrder: 7, active: true },
  { id: 'tile_grooming', name: 'Grooming', discountText: 'UP TO 60% OFF', imageUrl: '/src/assets/images/cat_grooming_makeup_1798550638442.jpg', targetCategory: 'BEAUTY', targetSubcategory: 'Skincare', displayOrder: 8, active: true },
  { id: 'tile_beauty_makeup', name: 'Beauty & Makeup', discountText: 'UP TO 60% OFF', imageUrl: '/src/assets/images/cat_beauty_home_1798548126780.jpg', targetCategory: 'BEAUTY', targetSubcategory: 'Makeup', displayOrder: 9, active: true },
  { id: 'tile_kids_wear', name: 'Kids Wear', discountText: '50-70% OFF', imageUrl: '/src/assets/images/cat_kids_footwear_1798548128288.jpg', targetCategory: 'KIDS', targetSubcategory: 'Boys Clothing', displayOrder: 10, active: true },
  { id: 'tile_mens_footwear', name: "Men's Footwear", discountText: '50-70% OFF', imageUrl: '/src/assets/images/cat_footwear_sneakers_1798550619650.jpg', targetCategory: 'MEN', targetSubcategory: 'Footwear', displayOrder: 11, active: true },
  { id: 'tile_womens_footwear', name: "Women's Footwear", discountText: '40-80% OFF', imageUrl: '/src/assets/images/cat_women_footwear_1798550635798.jpg', targetCategory: 'WOMEN', targetSubcategory: 'Footwear', displayOrder: 12, active: true },
  { id: 'tile_bags_belts', name: 'Bags, Belts & Wallets', discountText: '40-70% OFF', imageUrl: '/src/assets/images/cat_handbags_wallets_1798550619648.jpg', targetCategory: 'MEN', targetSubcategory: 'Accessories', displayOrder: 13, active: true },
  { id: 'tile_office_wear', name: 'Office Wear', discountText: '40-70% OFF', imageUrl: '/src/assets/images/cat_office_formal_1798550637644.jpg', targetCategory: 'WOMEN', targetSubcategory: 'Suits', displayOrder: 14, active: true },
  { id: 'tile_mens_ethnic', name: "Men's Ethnic Wear", discountText: 'UP TO 60% OFF', imageUrl: '/src/assets/images/cat_mens_ethnic_1798550617481.jpg', targetCategory: 'MEN', targetSubcategory: 'Ethnic Wear', displayOrder: 15, active: true },
  { id: 'tile_home_decor', name: 'Home Decor', discountText: '40-70% OFF', imageUrl: '/src/assets/images/cat_home_decor_1798550637911.jpg', targetCategory: 'HOME', targetSubcategory: 'Home Decor', displayOrder: 16, active: true },
  { id: 'tile_headphones', name: 'Headphones & Speakers', discountText: 'UP TO 70% OFF', imageUrl: '/src/assets/images/cat_headphones_travel_1798550619355.jpg', targetCategory: 'GENZ', targetSubcategory: 'Streetwear', displayOrder: 17, active: true },
  { id: 'tile_jewellery', name: 'Jewellery', discountText: 'UP TO 80% OFF', imageUrl: '/src/assets/images/cat_jewellery_gold_1798550619858.jpg', targetCategory: 'WOMEN', targetSubcategory: 'Jewellery', displayOrder: 18, active: true },
  { id: 'tile_bags_backpacks', name: 'Bags & Backpacks', discountText: '30-80% OFF', imageUrl: '/src/assets/images/cat_headphones_travel_1798550619355.jpg', targetCategory: 'MEN', targetSubcategory: 'Accessories', displayOrder: 19, active: true },
];

export interface Product {
  id: string;
  title: string;
  description: string;
  price: number;
  mrp?: number;
  discountPercent?: number;
  sizes: string[];
  category: CategorySlug;
  subcategory: string;
  categoryId?: string;
  categoryName?: string;
  thumbnail: string;
  imageRefs: string[];
  qrProductId: string;
  active: boolean;
  featured: boolean;
  returnAvailable?: boolean;
  returnDays?: number;
  replacementAvailable?: boolean;
  replacementDays?: number;
  policyConditions?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ProductQR {
  productId: string;
  qrImageData: string;
  updatedBy: string;
  updatedAt?: Timestamp | null;
}

export interface ProductMedia {
  id: string;
  productId: string;
  dataUrl: string;
  sortOrder: number;
  uploadedBy: string;
  createdAt?: Timestamp | null;
}

export interface InventoryDoc {
  productId: string;
  sizeStock: Record<string, number>;
  totalStock: number;
  soldCount: number;
  lowStockThreshold: number;
  updatedAt?: Timestamp | null;
}

export interface ProductCostDoc {
  productId: string;
  purchaseCost: number;
  shippingExpense: number;
  paymentFeePercent: number;
  updatedAt?: Timestamp | null;
}

export interface ShippingRulesDoc {
  defaultShippingCharge: number;
  freeShippingEnabled: boolean;
  freeShippingAbove: number;
  productOverrides: Record<string, number>;
  updatedAt?: Timestamp | null;
}

export interface ServiceablePincodeDoc {
  pinCode: string;
  region: string;
  shippingCharge: number; // -1 uses default rule
  estimatedDays: string;
  active: boolean;
  updatedAt?: Timestamp | null;
}

export interface CouponDoc {
  code: string;
  type: 'percentage' | 'fixed';
  value: number;
  minOrderValue: number;
  maxDiscount: number;
  startDate: string;
  expiryDate: string;
  usageLimit: number;
  usedCount: number;
  perCustomerLimit: number;
  active: boolean;
  updatedAt?: Timestamp | null;
}

export interface ReviewDoc {
  id: string;
  productId: string;
  orderId: string;
  userId: string;
  customerName: string;
  rating: number;
  comment: string;
  photos: string[];
  verifiedPurchase: boolean;
  hidden: boolean;
  createdAt?: Timestamp | null;
}

export interface ReturnRequestDoc {
  requestId: string;
  orderId: string;
  productId: string;
  productTitle: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  refundAmount: number;
  requestType?: 'return' | 'replacement';
  reason: ReturnReason;
  description: string;
  photos: string[];
  returnStatus: ReturnStatus;
  refundStatus: RefundStatus;
  adminNote: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface AdminLogDoc {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  adminEmail: string;
  adminUid: string;
  createdAt?: Timestamp | null;
}

export interface Banner {
  id: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  targetCategory: string;
  imageUrl: string;
  displayOrder: number;
  active: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface CategoryDoc {
  id: string;
  name: string;
  slug: CategorySlug;
  subcategories: string[];
  displayOrder: number;
  active: boolean;
  updatedAt?: Timestamp | null;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Address {
  id: string;
  fullName: string;
  phone: string;
  email: string;
  addressLine: string;
  city: string;
  state: string;
  pinCode: string;
  createdAt?: Timestamp | null;
}

export interface CartItem {
  id: string;
  productId: string;
  title: string;
  price: number;
  thumbnail: string;
  selectedSize: string;
  quantity: number;
  updatedAt?: Timestamp | null;
}

export interface WishlistItem {
  productId: string;
  title: string;
  price: number;
  thumbnail: string;
  category: CategorySlug;
  createdAt?: Timestamp | null;
}

export interface StatusHistoryEntry {
  status: OrderStatus;
  date: string;
  note?: string;
}

export interface Order {
  orderId: string;
  userId: string;
  productId: string;
  qrProductId: string;
  productTitle: string;
  productThumbnail: string;
  selectedSize: string;
  quantity: number;
  unitPrice: number;
  totalAmount: number;
  shippingCharge?: number;
  discountAmount?: number;
  couponCode?: string;
  statusHistory?: StatusHistoryEntry[];
  invoiceNumber?: string;
  paymentMethod: 'UPI_QR' | 'UPI_INTENT';
  transactionId?: string;
  upiApp?: string;
  verifiedPaymentId?: string;
  gatewayOrderId?: string;
  utrNumber: string;
  hasScreenshot: boolean;
  returnAvailable?: boolean;
  returnDays?: number;
  replacementAvailable?: boolean;
  replacementDays?: number;
  policyConditions?: string;
  status: OrderStatus;
  customerName: string;
  customerPhone: string;
  alternatePhone?: string;
  customerEmail: string;
  addressLine: string;
  areaLocality?: string;
  city: string;
  state: string;
  pinCode: string;
  landmark?: string;
  adminNote: string;
  deliveredAt?: Timestamp | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ChatRoom {
  id: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  status: 'open' | 'closed';
  lastMessage: string;
  lastSender: 'customer' | 'admin';
  unreadForAdmin: number;
  unreadForCustomer: number;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderRole: 'customer' | 'admin';
  senderName: string;
  text: string;
  createdAt?: Timestamp | null;
}

export interface StoreSettings {
  supportEmail: string;
  adminOnline: boolean;
  maintenanceMode?: boolean;
  maintenanceMessage?: string;
  returnWindowDays?: number;
  gstNumber?: string;
  gstRate?: number;
  promoStripMessages?: string[];
  registeredBusinessInfo?: string;
  upiId?: string;
  upiPayeeName?: string;
  upiTransactionNote?: string;
  directUpiEnabled?: boolean;
  productQrEnabled?: boolean;
  updatedAt?: Timestamp | null;
}

export type AdminTab =
  | 'overview'
  | 'analytics'
  | 'products'
  | 'inventory'
  | 'orders'
  | 'pending'
  | 'returns'
  | 'coupons'
  | 'shipping'
  | 'reviews'
  | 'chats'
  | 'banners'
  | 'categories'
  | 'customers'
  | 'logs'
  | 'settings';

export type AppRoute =
  | { page: 'home' }
  | { page: 'catalog'; category?: CategorySlug | 'ALL'; subcategory?: string; categoryTileId?: string; search?: string; sort?: 'newest' | 'price_asc' | 'price_desc' | 'popular' | 'rating' }
  | { page: 'product'; productId: string }
  | { page: 'checkout'; productId: string; selectedSize?: string; quantity?: number; couponCode?: string }
  | { page: 'checkout-address'; productId: string; selectedSize?: string; quantity?: number; couponCode?: string }
  | { page: 'order-confirm'; productId: string; txRef?: string; sessionToken?: string; orderId?: string; selectedSize?: string; quantity?: number; couponCode?: string }
  | { page: 'bag' }
  | { page: 'wishlist' }
  | { page: 'track' }
  | { page: 'account'; tab?: 'orders' | 'returns' | 'addresses' | 'profile' }
  | { page: 'admin'; tab?: AdminTab }
  | { page: 'admin-login' }
  | { page: 'policy'; slug: 'about' | 'contact' | 'faq' | 'terms' | 'privacy' | 'shipping' | 'cancellation' | 'returns' }
  | { page: 'notfound' };
