import {CommercePage} from '@/components/cart/commerce-page';
import {getCustomerProfile} from '@/lib/server/customers/profile';
import {paymentAvailability} from '@/lib/server/payments/config';
import {noIndexMetadata} from '@/lib/seo';
export const dynamic = 'force-dynamic';
export const metadata={title:'Checkout | TouchTel',...noIndexMetadata};
export default async function Page(){
  const profile = await getCustomerProfile();
  return <CommercePage checkout payments={paymentAvailability()} profile={profile ? {
    name: profile.name,
    email: profile.email,
    phone: profile.phone ?? '',
    addressLine1: profile.addressLine1 ?? '',
    addressLine2: profile.addressLine2 ?? '',
    city: profile.city ?? '',
    region: profile.region ?? '',
    postalCode: profile.postalCode ?? '',
    country: profile.country || 'Canada',
  } : null}/>;
}
