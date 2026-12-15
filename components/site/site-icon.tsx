export type SiteIconName = 'phone' | 'laptop' | 'tablet' | 'desktop' | 'gaming' | 'gadgets' | 'repair' | 'shield' | 'diagnosis' | 'call' | 'email' | 'globe' | 'location';

export function SiteIcon({name, size = 30}: {name: SiteIconName; size?: number}) {
  return <img className="site-icon" src={`/assets/icons/${name}.png`} alt="" aria-hidden="true"
    width={size} height={size} loading="lazy" decoding="async"
    style={{width: size, height: size, objectFit: 'contain', background: 'transparent', flexShrink: 0, display: 'block'}} />;
}
