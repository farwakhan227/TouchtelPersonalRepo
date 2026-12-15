'use client';
import {Children,useEffect,useState,type ReactNode} from 'react';
import {ArrowLeft,ArrowRight} from 'lucide-react';
import {Carousel,CarouselContent,CarouselItem,type CarouselApi} from '@/components/ui/carousel';

export function ProductCarousel({children}:{children:ReactNode}) {
 const items=Children.toArray(children);
 const [api,setApi]=useState<CarouselApi>();
 const [hover,setHover]=useState(false);
 const [keyboardFocus,setKeyboardFocus]=useState(false);
 const [dragging,setDragging]=useState(false);
 const [reduced,setReduced]=useState(true);
 const [visible,setVisible]=useState(true);
 const [revision,setRevision]=useState(0);
 const [navigation,setNavigation]=useState({moving:false,previous:false,next:false});
 useEffect(()=>{
   const media=matchMedia('(prefers-reduced-motion: reduce)');
   const update=()=>setReduced(media.matches);
   const visibility=()=>setVisible(!document.hidden);
   update();visibility();
   media.addEventListener('change',update);
   document.addEventListener('visibilitychange',visibility);
   return()=>{media.removeEventListener('change',update);document.removeEventListener('visibilitychange',visibility);};
 },[]);
 useEffect(()=>{
   if(!api)return;
   const update=()=>{
     setNavigation({moving:api.scrollSnapList().length>1,previous:api.canScrollPrev(),next:api.canScrollNext()});
     setRevision(value=>value+1);
   };
   const down=()=>setDragging(true);
   const up=()=>{setDragging(false);update();};
   update();
   api.on('reInit',update).on('select',update).on('settle',update).on('pointerDown',down).on('pointerUp',up);
   return()=>{api.off('reInit',update).off('select',update).off('settle',update).off('pointerDown',down).off('pointerUp',up);};
 },[api]);
 useEffect(()=>{
   if(!api||!navigation.moving||hover||keyboardFocus||dragging||reduced||!visible)return;
   const timer=window.setTimeout(()=>{
     if(api.canScrollNext())api.scrollNext();
     else api.scrollTo(0); // Embla safely disables looping when there is insufficient content.
   },4500);
   return()=>window.clearTimeout(timer);
 },[api,navigation.moving,hover,keyboardFocus,dragging,reduced,visible,revision]);
 const navigate=(direction:'previous'|'next')=>{
   setKeyboardFocus(false);
   setRevision(value=>value+1);
   if(direction==='previous')api?.scrollPrev(reduced);
   else api?.scrollNext(reduced);
 };
 return <Carousel className="product-carousel" aria-label="Featured product slider" setApi={setApi}
   opts={{loop:true,align:'start',duration:reduced?0:35,watchDrag:navigation.moving}}
   onMouseEnter={()=>setHover(true)} onMouseLeave={()=>setHover(false)}
   onPointerDownCapture={()=>setKeyboardFocus(false)}
   onFocusCapture={event=>setKeyboardFocus(event.target.matches(':focus-visible'))}
   onBlurCapture={event=>{if(!event.currentTarget.contains(event.relatedTarget))setKeyboardFocus(false);}}
   onKeyDownCapture={event=>{
     if(event.key==='ArrowLeft'||event.key==='ArrowRight'){
       event.preventDefault();navigate(event.key==='ArrowLeft'?'previous':'next');
     }
   }}>
   <CarouselContent className="product-rail">{items.map((item,index)=><CarouselItem key={index} className="product-slide" aria-label={`${index+1} of ${items.length}`}>{item}</CarouselItem>)}</CarouselContent>
   {navigation.moving&&<div className="product-slider-controls">
     <button type="button" aria-label="Previous products" disabled={!navigation.previous} onClick={()=>navigate('previous')}><ArrowLeft size={17}/></button>
     <button type="button" aria-label="Next products" disabled={!navigation.next} onClick={()=>navigate('next')}><ArrowRight size={17}/></button>
   </div>}
 </Carousel>;
}
