'use client';
import './announcement-ribbon.css';
import {AnnouncementRibbon} from './announcement-ribbon';
import {WelcomeVoucherPopup} from './welcome-voucher';
import {MiniCart} from '@/components/cart/mini-cart';
import {CustomerAccountControl} from '@/components/site/customer-account-control';
import {usePublicCategories} from '@/components/cart/cart-provider';
import {markHomeChoice} from '@/lib/site/mobile-landing';
import {contact} from '@/lib/contact';
import {trackDirectionsClick,trackPhoneClick} from '@/lib/analytics';
import {useState} from 'react';


import {ShoppingCart,Wrench,House,Users,Settings,Newspaper,Mail,MapPin,Phone,Headphones,Search,Menu,X} from 'lucide-react';
import {toast} from 'sonner';
const soon=(name:string)=>toast.info(name+' is coming soon.',{description:`Please call ${contact.phone} for help today.`});
export const navigation=[{name:'Shop',Icon:ShoppingCart,href:'/shop'},{name:'Book a Repair',Icon:Wrench,href:'/book-a-repair'},{name:'Home',Icon:House,href:'/'},{name:'About Us',Icon:Users,href:'/about-us'},{name:'Services',Icon:Settings,href:'/services'},{name:'Blog',Icon:Newspaper,href:'/blog'},{name:'Contact Us',Icon:Mail,href:'/contact-us'}];
export function SiteHeader({active,count=0,total=0,onSearch,onCategoryChange}:{active:'Blog'|'Shop'|'Home'|'Book a Repair'|'Services'|'About Us'|'Contact Us'|'Account';count?:number;total?:number;onSearch?:(query:string,category:string)=>void;onCategoryChange?:(category:string)=>void}){
const categories=usePublicCategories();const [mobileOpen,setMobileOpen]=useState(false);const [query,setQuery]=useState('');const [filter,setFilter]=useState('All');
return <><a className="skip-link" href="#main">Skip to content</a><header><AnnouncementRibbon/><div className="utility"><div className="container utility-inner"><div className="contacts"><a href={contact.mapsUrl} target="_blank" rel="noopener noreferrer" className="contact-address-link" onClick={()=>trackDirectionsClick('header')}><MapPin size={13}/>{contact.addressShort}</a><a href={contact.phoneHref} onClick={()=>trackPhoneClick('header')}><Phone size={13}/>{contact.phone}</a><a href={'mailto:'+contact.email}><Mail size={14}/>{contact.email}</a></div><div className="utility-links"><a href="/track">Track</a><a href="/about-us#faq">FAQs</a><CustomerAccountControl /></div></div></div>
 <div className="container main-header"><a href="/" aria-label={`${contact.businessName} Home`} className="logo" onClick={markHomeChoice}><img src="/assets/logo.png" alt="TouchTel – Fix Your Phone logo"/></a><form className="search" role="search" onSubmit={e => { e.preventDefault(); if(onSearch){onSearch(query.trim(),filter);}else{window.location.assign('/shop?q='+encodeURIComponent(query.trim())+'&category='+encodeURIComponent(filter)+'#shop-results');} }}><input aria-label="Search featured products" placeholder="Search for products and accessories…" value={query} onChange={e => setQuery(e.target.value)}/><label className="sr-only" htmlFor="search-category">Product category</label><select id="search-category" value={filter} onChange={e => {setFilter(e.target.value);onCategoryChange?.(e.target.value);}}><option value="All">All Categories</option>{categories.map(category => <option key={category.slug} value={category.slug}>{category.name}</option>)}</select><button aria-label="Search" type="submit"><Search size={23}/></button></form><MiniCart/></div>
 <div className="nav-bar"><div className="container nav-inner"><button className="menu-toggle" onClick={() => setMobileOpen(!mobileOpen)} aria-expanded={mobileOpen} aria-controls="main-navigation">{mobileOpen ? <X /> : <Menu />}Menu</button><nav id="main-navigation" aria-label="Main navigation" className={mobileOpen ? 'open' : ''}>{navigation.map(({name,Icon,href}) => href ? <a key={name} href={href} aria-current={active===name?'page':undefined} onClick={()=>{ setMobileOpen(false); if (href === "/") markHomeChoice(); }}><Icon aria-hidden="true"/>{name==='Book a Repair'?'Repair':name}</a> : <button key={name} onClick={()=>soon(name)}><Icon aria-hidden="true"/>{name}</button>)}</nav><a className="help" href={contact.phoneHref} onClick={()=>trackPhoneClick('header_help')}><Headphones size={30}/><span>Need Help?<strong>{contact.phone}</strong></span></a></div></div></header><WelcomeVoucherPopup/></>;
}
