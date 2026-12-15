import { canadianMessages } from "@/lib/address/canada";

export const checkoutErrorMessages: Record<string, string> = {
  'voucher-invalid': 'Invalid voucher code.',
  'voucher-expired': 'This voucher has expired.',
  'voucher-cancelled': 'This voucher has been cancelled.',
  'voucher-inactive': 'This voucher is not currently active.',
  'voucher-sale-items': 'This voucher is not valid for discounted items.',
  'voucher-changed': 'This voucher changed. Apply it again before checking out.',
  "invalid-name": "Enter your full name.",
  "invalid-email": "Enter a valid email address.",
  "invalid-phone": canadianMessages.phone,
  "invalid-address": "Enter your street address.",
  "invalid-city": "Enter your city.",
  "invalid-region": canadianMessages.region,
  "invalid-postal": canadianMessages.postal,
  "invalid-country": canadianMessages.country,
  "empty-cart": "Your cart is empty.",
  "invalid-quantity": "Check the item quantities and try again.",
  "unavailable-product": "An item in your cart is no longer available.",
  "insufficient-stock": "An item does not have enough stock for this order.",
  "invalid-payment": "Choose cash on pickup, E-Transfer, or card.",
  "etransfer-unavailable": "E-Transfer is not available until the business name and E-Transfer email are configured.",
  "etransfer-amount": "Amount paid must match the order total.",
  "etransfer-date": "Enter a payment date that is not in the future.",
  "etransfer-email": "Enter the email address used to send the E-Transfer.",
  "proof-type": "Upload a JPG, PNG, or WebP image. SVG files are not accepted.",
  "proof-size": "That image is larger than 5 MB. Choose a smaller screenshot.",
  "proof-fields": "Check the transfer details and try again.",
  "proof-pending": "A transfer proof is already waiting for review.",
  "proof-closed": "This payment has already been reviewed.",
  "proof-unavailable": "The transfer proof could not be submitted. Try again.",
  "card-unavailable": "Card payments are not available until Stripe test keys are configured.",
  "card-start-failed": "Card payment could not be started. Please try again.",
  "card-unconfirmed": "Card payment was not confirmed by the payment provider.",
  "card-failed": "The card payment did not succeed. No order was created.",
  unavailable: "The order could not be placed. Try again.",
};

export function checkoutErrorMessage(code: string) {
  return checkoutErrorMessages[code] ?? checkoutErrorMessages.unavailable;
}
