/** Single source of truth for public business details (match Google Business Profile). */
export const contact = {
  businessName: "TouchTel – Fix Your Phone",
  yearsInBusiness: "15+",
  phone: "(416) 291-9800",
  phoneHref: "tel:+14162919800",
  email: "support@touchtel.ca",
  addressLine: "5641 Steeles Ave E, Unit 3",
  cityLine: "Scarborough, ON M1V 5P6",
  address: "5641 Steeles Ave E, Unit 3, Scarborough, ON M1V 5P6",
  addressWithCountry: "5641 Steeles Ave E, Unit 3, Scarborough, ON M1V 5P6, Canada",
  /** Header / footer short line (includes postal code). */
  addressShort: "5641 Steeles Ave E, Unit 3, Scarborough, ON M1V 5P6",
  mapsUrl:
    "https://www.google.com/maps/search/?api=1&query=" +
    encodeURIComponent("5641 Steeles Ave E, Unit 3, Scarborough, ON M1V 5P6"),
  googleBusinessUrl: "https://share.google/7Crco3XuLWKSV9Rx9",
  website: "https://touchtel.ca",
  /** Store hours aligned with Google Business Profile. */
  openingHours: [
    { days: "Monday – Friday", hours: "10:00 AM – 8:00 PM" },
    { days: "Saturday", hours: "10:00 AM – 7:00 PM" },
    { days: "Sunday", hours: "11:00 AM – 5:00 PM" },
  ] as const,
  holidayHoursNote:
    "Hours may change on statutory holidays. Call or message us on WhatsApp to confirm before you visit.",
};

export function whatsappHref(message: string) {
  const digits = contact.phoneHref.replace(/\D/g, "");
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
