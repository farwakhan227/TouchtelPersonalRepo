import { torontoToday } from '@/lib/admin/calendar-date';
import { canadianMessages, normalizeCanadianCountry, normalizeCanadianPhone, normalizeCanadianPostalCode, normalizeCanadianProvince } from '@/lib/address/canada';

export const deviceTypes = ['Mobile Phone','Laptop','Tablet','Mac','Gaming Console','Other Gadget'] as const;
export type DeviceType = typeof deviceTypes[number];
export const brandsByDevice: Record<DeviceType,string[]> = {
 'Mobile Phone':['Apple','Samsung','Google','Motorola','OnePlus','Other'],
 Laptop:['Apple','Dell','HP','Lenovo','ASUS','Acer','Microsoft','Other'],
 Tablet:['Apple','Samsung','Microsoft','Lenovo','Other'],
 Mac:['Apple','Dell','HP','Lenovo','ASUS','Acer','Microsoft','Other'],
 'Gaming Console':['Sony','Microsoft','Nintendo','Other'],
 'Other Gadget':['Apple','Samsung','Sony','Other'],
};

const appleComputers = ['MacBook Air 13-inch','MacBook Air 15-inch','MacBook Pro 13-inch','MacBook Pro 14-inch','MacBook Pro 16-inch','iMac 21.5-inch','iMac 24-inch','iMac 27-inch','Mac mini','Mac Studio','Mac Pro'];
// Display choices only; the existing free-text repair model stores the selection.
export const modelsByDevice: Partial<Record<DeviceType, Record<string, readonly string[]>>> = {
 'Mobile Phone': {
  Apple: ['iPhone 8','iPhone 8 Plus','iPhone X','iPhone XR','iPhone XS','iPhone XS Max','iPhone SE (2nd generation)','iPhone SE (3rd generation)', ...[11,12,13,14,15,16].flatMap(n => [`iPhone ${n}`,`iPhone ${n} Pro`,`iPhone ${n} Pro Max`]), 'iPhone 12 mini','iPhone 13 mini','iPhone 14 Plus','iPhone 15 Plus','iPhone 16 Plus'],
  Samsung: [...[20,21,22,23,24,25].flatMap(n => [`Galaxy S${n}`,`Galaxy S${n}+`,`Galaxy S${n} Ultra`]), 'Galaxy A12','Galaxy A13','Galaxy A14','Galaxy A15','Galaxy A16','Galaxy A25','Galaxy A35','Galaxy A55','Galaxy Note 20','Galaxy Note 20 Ultra', ...[3,4,5,6].flatMap(n => [`Galaxy Z Fold${n}`,`Galaxy Z Flip${n}`])],
 },
 Tablet: {Apple: ['iPad (9th generation)','iPad (10th generation)','iPad Air (4th generation)','iPad Air (5th generation)','iPad Air 11-inch','iPad Air 13-inch','iPad mini (5th generation)','iPad mini (6th generation)','iPad mini (A17 Pro)','iPad Pro 11-inch','iPad Pro 12.9-inch','iPad Pro 13-inch']},
 Laptop: {Apple: appleComputers},
 Mac: {Apple: appleComputers},
};

export const services = ['Screen / Panel Replacement','Battery Replacement','Water Damage Repair','Charging Port Repair','Software / Performance Issue','Diagnostic / Not Sure','Other Repair'];
/** Max length for joined service labels stored in repair_bookings.service_type. */
export const serviceTypeMaxLength = 255;
export function splitServices(value: string): string[] {
  return [...new Set(value.split(',').map((part) => part.trim()).filter(Boolean))];
}
export function joinServices(values: readonly string[]): string {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))].join(', ');
}
export function areServicesAllowed(values: readonly string[], extraAllowed: readonly string[] = []): boolean {
  if (!values.length) return false;
  const allowed = new Set<string>([...services, ...extraAllowed]);
  return values.every((value) => allowed.has(value));
}
export interface RepairDraft {device:DeviceType;brand:string;model:string;serial?:string;service:string;issue:string;name:string;phone:string;email:string;preferredDate:string;customerNote?:string;photoName?:string;shippingAddress?:{street:string;unit:string;city:string;region:string;postalCode:string;country:string}}
/** Store-local calendar day (America/Toronto) for preferred-date min/validation. */
export function localDate(now = new Date()) {
  return torontoToday(now);
}
export function validateRepair(d:RepairDraft): Record<string,string> {
 const errors:Record<string,string>={};
 if(!brandsByDevice[d.device].includes(d.brand))errors.brand='Select a brand for your device.';
 if(!d.model.trim())errors.model='Enter your device model, or type Not sure.';
 if(!areServicesAllowed(splitServices(d.service)))errors.service='Select at least one service.';
 if(d.issue.trim().length<10)errors.issue='Please describe the issue in at least 10 characters.';
 if(!d.name.trim())errors.name='Enter your full name.';
 if(!normalizeCanadianPhone(d.phone))errors.phone=canadianMessages.phone;
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email))errors.email='Enter a valid email address.';
 if(d.serial&&d.serial.trim().length>80)errors.serial='Enter a shorter serial or IMEI.';
 if(d.customerNote&&d.customerNote.trim().length>500)errors.customerNote='Keep the note under 500 characters.';
 if(d.preferredDate&&d.preferredDate<localDate())errors.preferredDate='Choose today or a future date.';
 if(d.shippingAddress){
  if(!d.shippingAddress.street.trim())errors['shipping-street']='Enter your street address.';
  if(!d.shippingAddress.city.trim())errors['shipping-city']='Enter your city.';
  if(!normalizeCanadianProvince(d.shippingAddress.region))errors['shipping-region']=canadianMessages.region;
  if(!normalizeCanadianPostalCode(d.shippingAddress.postalCode))errors['shipping-postalCode']=canadianMessages.postal;
  if(!normalizeCanadianCountry(d.shippingAddress.country))errors['shipping-country']=canadianMessages.country;
 }
 return errors;
}
