'use client';
import { productConditionClass } from '@/lib/catalog/product-condition';
import { ProductSaleBadge, ProductSavings } from '@/components/catalog/sale-pricing';

import {useCart,usePublicCategories} from '@/components/cart/cart-provider';
import { useState, useEffect, type ReactNode } from 'react';
import { ArrowRight, ShoppingCart } from 'lucide-react';
import { toast } from 'sonner';
import { Toaster } from '@/components/ui/sonner';
import {categoryFallbackRegion,resolvePublicCategory} from '@/lib/catalog/public-categories';
import {formatMoney} from '@/lib/catalog/products';
import { warrantyLabel,availabilityLabel, type StorefrontProduct } from '@/lib/catalog/storefront-types';
import { CatalogImage } from '@/components/catalog/catalog-image';
import { ReferenceImage } from './reference-image';
import {SiteHeader} from '@/components/site/site-header';
import {SiteFooter} from '@/components/site/site-footer';
import {HomeHero} from './home-hero';
import {WelcomeOfferStrip} from './welcome-offer-strip';
import {ProductCarousel} from './product-carousel';
import {CategoryCarousel} from './category-carousel';
import {GoogleReviews} from '@/components/reviews/google-reviews';


import { contact } from '@/lib/contact';
function ProductCard({ product, onAdd }: {
    product: StorefrontProduct;
    onAdd: (p: StorefrontProduct) => void;
}) { return <article className="product-card"><div className="product-image"><ProductSaleBadge product={product}/><a className="product-image-link" href={'/product/'+product.slug} aria-label={'View '+product.name}><CatalogImage image={product.images[0]} label={product.name} fit="meet"/></a><div className="badges"><span className={`condition ${productConditionClass(product.condition)}`}>{product.condition}</span></div></div><small className="product-meta">{[product.brand,product.device||product.category].filter(Boolean).join(" · ")}</small><h3><a href={'/product/'+product.slug}>{product.name}</a></h3><p>{product.detail}</p><small className="product-stock">{availabilityLabel(product)}</small>{warrantyLabel(product)&&<small className="product-stock">Warranty: {warrantyLabel(product)}</small>}<div className="price"><strong className={product.previousPrice!=null ? 'discount' : ''}>{formatMoney(product.price)}</strong>{product.previousPrice!=null && <del>{formatMoney(product.previousPrice)}</del>}</div><ProductSavings product={product}/><button className="button product-add" disabled={product.stock===0} onClick={() => onAdd(product)}>{product.stock===0?'Out of Stock':<><ShoppingCart size={18}/>Add to Cart</>}</button></article>; }
export function HomePage({ products, children }: {
    products: StorefrontProduct[];
    children?: ReactNode;
}) {
    const categories = usePublicCategories();
    const stockedCategories = categories.filter((category) => products.some((product) => product.categorySlug === category.slug));
    const [filter, setFilter] = useState('All');
    const [condition, setCondition] = useState('All');
    const [query, setQuery] = useState('');
    const [search, setSearch] = useState('');
    useEffect(()=>{
      const params=new URLSearchParams(window.location.search);
      setSearch(params.get('q')||'');
      const stocked=categories.filter((category)=>products.some((product)=>product.categorySlug===category.slug));
      setFilter(resolvePublicCategory(params.get('category'), stocked));
    },[categories, products]);
    const cart = useCart();
    const visible = products.filter(p => (filter === 'All' || p.categorySlug === filter) && (condition === 'All' || p.condition === condition) && `${p.name} ${p.detail}`.toLowerCase().includes(search.toLowerCase()));
    const selectCategory = (value: string) => { setFilter(value); setSearch(''); setQuery(''); document.getElementById('featured')?.scrollIntoView({ behavior: 'smooth' }); };
    const add = (p: StorefrontProduct) => { const result = cart.add(p, 1); if (result === 'out') return; if (result === 'limit') { toast.error(`Only ${p.stock ?? 0} in stock.`); return; } toast.success(`${p.name} added to your preview cart.`); };
    return <><SiteHeader active="Home" onCategoryChange={setFilter} onSearch={(value,category)=>{setSearch(value);setFilter(category);document.getElementById('featured')?.scrollIntoView({behavior:'smooth'});}}/>
 <main id="main"><HomeHero /><WelcomeOfferStrip /><div className="container home-top"><section className="featured" id="featured" aria-labelledby="featured-title"><div className="section-heading"><h2 id="featured-title">Featured Products</h2><div className="filters" role="group" aria-label="Filter featured products"><button aria-pressed={filter === 'All'} className={filter === 'All' ? 'active' : ''} onClick={() => setFilter('All')}>All</button>{stockedCategories.map(f => <button key={f.slug} aria-pressed={f.slug === filter} className={filter === f.slug ? 'active' : ''} onClick={() => setFilter(f.slug)}>{f.name}</button>)}</div><label className="condition-filter"><span className="sr-only">Product condition</span><select aria-label="Product condition" value={condition} onChange={e => setCondition(e.target.value)}><option value="All">All conditions</option><option>New</option><option>Used</option><option>Open Box</option><option>Mint Condition</option><option>Refurbished</option><option>For Parts</option></select></label></div><p className="home-local">Cell phone, laptop and MacBook repair in Scarborough and across the GTA — with the price agreed before we start. Then shop tested used iPhones, Samsung phones, MacBooks and accessories, with free in-store pickup at our Steeles Ave E location.</p>{search && <p className="search-summary">Results for “{search}” <button onClick={() => { setSearch(''); setQuery(''); }}>Clear search</button></p>}<ProductCarousel key={`${filter}-${condition}-${search}`}>{visible.map(p => <ProductCard key={p.id} product={p} onAdd={add}/>)}</ProductCarousel>{visible.length === 0 && <div className="empty"><h3>No matching products</h3><p>Try another search or browse all featured products.</p><button className="button" onClick={() => { setFilter('All'); setCondition('All'); setSearch(''); setQuery(''); }}>Show all products</button></div>}</section><section className="categories" aria-label="Device categories"><CategoryCarousel>{stockedCategories.map(c => <button key={c.slug} onClick={() => selectCategory(c.slug)}>{c.imageUrl ? <img src={c.imageUrl} alt="" /> : <ReferenceImage region={categoryFallbackRegion(c.slug)} label=""/>}<strong>{c.name}</strong></button>)}</CategoryCarousel></section></div>
 <div className="container home-support"><TrustStrip /><div id="home-reviews"><GoogleReviews /></div></div>
 {children}
 <section className="accessories"><div className="accessory-left"><ReferenceImage region={[0, 1337, 213, 159]} label="Wireless earphones"/></div><div className="accessory-right"><ReferenceImage region={[486, 1337, 538, 159]} label="Cases, cables, chargers and keyboards"/></div><div className="container accessory-content"><h2>Best Quality Products<br />for Your Devices</h2><p>Chargers, cases, and cables from a Scarborough phone accessories store.</p><button className="button yellow-button" onClick={() => selectCategory('accessories')}>Shop Accessories<ArrowRight size={18}/></button></div></section></main><SiteFooter/><Toaster position="bottom-right" theme="light" richColors closeButton/></>;
}
function TrustStrip() { return (<section className="trust" aria-label="Our service promises">{[['home-pickup', 'Free Local Pickup', 'In-store at our Scarborough shop (not courier delivery)'], ['home-warranty', '90 Days Warranty', 'On all repairs except physical or water damage'], ['home-payments', 'Secure Payments', 'Multiple Payment Options'], ['home-support', 'Customer Support', 'Always Here to Help']].map(([Icon, title, detail]) => { return <div key={String(title)}><img className="home-feature-icon" src={`/assets/icons/${Icon}.png`} alt="" aria-hidden="true" width={38} height={38} loading="lazy" decoding="async" /><span><strong>{String(title)}</strong><small>{String(detail)}</small></span></div>; })}</section>); }


