const messages: Record<string, string> = {
  "invalid-tax": "Enter a tax percentage from 0 to 100 with up to two decimal places.",
  "missing-name": "Enter a product name.",
  "missing-slug": "Enter a slug. It is created from the product name until you edit it.",
  "missing-sku": "Enter a SKU.",
  "duplicate-slug": "That slug is already in use.",
  "duplicate-sku": "That SKU is already in use.",
  "invalid-product-metadata": "Check client product details: amounts must be nonnegative with up to 2 decimal places; commission must be 0–100%; reorder level must be a nonnegative whole number. Values must fit the allowed field size.",
  "invalid-price": "Enter a price of 0 or more, using up to 2 decimal places.",
  "invalid-discount": "Choose one discount method. Compare-at must exceed the selling price; percentage must be a whole number from 1 to 99.",
  "invalid-compare": "Enter a compare-at price of 0 or more, or leave it blank.",
  "invalid-stock": "Stock must be a whole number of 0 or more.",
  "stock-changed": "Stock changed while this form was open. The other product details were not saved. Refresh and try the stock change again.",
  "invalid-threshold": "Low-stock threshold must be a whole number of 0 or more.",
  "invalid-sort": "Sort order must be a whole number of 0 or more.",
  "invalid-category": "Choose a valid category.",
  "invalid-brand": "Choose a valid brand.",
  "invalid-condition": "Choose a valid condition (New, Used, Open Box, Mint Condition, Refurbished, or For Parts).",
  "invalid-specs": "Each specification needs a short name and text value.",
  "invalid-images": "The image list could not be saved. Refresh the page and try again.",
  "image-type": "Use a JPEG, PNG, or WebP image.",
  "image-too-large": "Each image must be 5 MB or smaller.",
  "too-many-images": "A product can have up to 12 images.",
  "image-storage": "The image could not be saved. Try again.",
  "invalid-adjustment": "Enter a whole-number change that does not take stock below 0.",
  "missing-reason": "Choose a reason for the stock change.",
  "not-found": "That record could not be found.",
  "missing-title": "Enter a title.",
  "missing-address": "The title needs a letter or number so a web address can be created.",
  "duplicate-address": "The web address is already used by another article. Change the Web address box. If that box was empty, change the title instead. The rest of what you typed is still in the form.",
  "missing-category": "Enter a category, such as Repair guide.",
  "missing-excerpt": "Enter the short summary that appears on the blog list.",
  "missing-body": "Write the article in the box. Your other answers are still in the form.",
  unavailable: "The catalog could not be saved. Try again.",
};

export function AdminNotice({ error, saved }: { error?: string; saved?: string }) {
  if (error && messages[error]) {
    return (
      <p className="admin-notice admin-notice-error" role="alert">
        {messages[error]}
      </p>
    );
  }
  if (saved === "1") {
    return (
      <p className="admin-notice" role="status">
        Saved.
      </p>
    );
  }
  return null;
}
