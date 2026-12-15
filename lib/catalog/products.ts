export type ProductCondition =
  | 'New'
  | 'Used'
  | 'Open Box'
  | 'Mint Condition'
  | 'Refurbished'
  | 'For Parts';
export type Category = 'Phones' | 'Laptops' | 'Accessories' | 'Gaming' | 'Smart Watches';
export type ImageRegion = readonly [
    number,
    number,
    number,
    number
];
export interface Product {
    id: string;
    name: string;
    detail: string;
    price: number;
    previousPrice?: number;
    condition: ProductCondition;
    category: Category;
    image: ImageRegion;
}
export const products: Product[] = [
    { id: 'iphone-15-pro-max', name: 'New iPhone 15 Pro Max 256GB (Unlocked)', detail: 'Unlocked · 256GB', price: 1099, previousPrice: 1299, condition: 'New', category: 'Phones', image: [51, 1000, 99, 116] },
    { id: 'galaxy-s24', name: 'New Samsung Galaxy S24 128GB Black', detail: '128GB · Black', price: 899, condition: 'New', category: 'Phones', image: [216, 1000, 104, 116] },
    { id: 'macbook-air-m2', name: 'Used MacBook Air M2 8GB 256GB', detail: '8GB · 256GB', price: 1199, condition: 'Used', category: 'Laptops', image: [367, 1000, 126, 116] },
    { id: 'dualsense', name: 'New PlayStation 5 Controller White', detail: 'DualSense · White', price: 89, condition: 'New', category: 'Gaming', image: [528, 1000, 129, 116] },
    { id: 'airpods-pro-2', name: 'New Apple AirPods Pro 2 USB-C', detail: 'USB-C', price: 249, condition: 'New', category: 'Accessories', image: [710, 1000, 101, 116] },
    { id: 'gaming-console', name: 'Used Gaming Console Bundle', detail: 'Console + wireless controller', price:399, condition:'Used', category:'Gaming', image:[645,599,103,88] },
    { id: 'wireless-earbuds', name: 'New Wireless Earbuds Black', detail: 'Black · Charging case included', price:79, condition:'New', category:'Accessories', image:[892,599,83,88] },
    { id: 'performance-laptop', name: 'Used Performance Laptop', detail: 'Refurbished · Charger included', price:699, condition:'Used', category:'Laptops', image:[159,599,95,88] },
    { id: 'gaming-desktop', name: 'New Gaming Desktop PC', detail: 'RGB tower · Desktop computer', price:1299, previousPrice:1449, condition:'New', category:'Gaming', image:[528,599,85,88] },
    { id: 'galaxy-watch-6', name: 'Used Samsung Galaxy Watch 6 44mm Black', detail: '44mm · Black', price: 329, condition: 'Used', category: 'Smart Watches', image: [862, 1000, 106, 116] },
];
export const categories: {
    name: string;
    filter: Category | 'All';
    image: ImageRegion;
}[] = [
    { name: 'Mobile Phones', filter: 'Phones', image: [43, 599, 91, 88] }, { name: 'Laptops', filter: 'Laptops', image: [159, 599, 95, 88] },
    { name: 'Tablets', filter: 'All', image: [288, 599, 76, 88] }, { name: 'Mac', filter: 'Laptops', image: [393, 599, 108, 88] },
    { name: 'PC & Accessories', filter: 'Accessories', image: [528, 599, 85, 88] }, { name: 'Gaming', filter: 'Gaming', image: [645, 599, 103, 88] },
    { name: 'Smart Watches', filter: 'Smart Watches', image: [776, 599, 85, 88] }, { name: 'Other Gadgets', filter: 'Accessories', image: [892, 599, 83, 88] },
];
export const formatMoney = (value: number) => new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' }).format(value);
// Replace this repository adapter with an API call when the catalog backend is added.
export async function getFeaturedProducts(): Promise<Product[]> { return products; }

