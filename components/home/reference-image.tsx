import type { ImageRegion } from '@/lib/catalog/products';
// Reuse only photographic regions from the supplied mockup. Replace these with
// individual catalog image URLs when original high-resolution photos are supplied.
export function ReferenceImage({ region, label, className = '', fit = 'slice' }: {
    region: ImageRegion;
    label: string;
    className?: string;
    fit?: 'meet' | 'slice';
}) {
    return <svg className={className} viewBox={region.join(' ')} role="img" aria-label={label} preserveAspectRatio={"xMidYMid " + fit}><image href="/assets/home-reference.png" width="1024" height="1536"/></svg>;
}
