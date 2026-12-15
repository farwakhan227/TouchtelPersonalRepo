"use client";

import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export function CheckoutDialogs({
  shipping = false,
  confirm,
  totalLabel,
  continuing,
  success,
  problem,
  loggedIn,
  onCancel,
  onContinue,
  onCloseProblem,
}: {
  shipping?: boolean;
  confirm: "cod" | "etransfer" | "card" | null;
  totalLabel: string;
  continuing: boolean;
  success: { orderNumber: string; method: "cod" | "etransfer" | "card" } | null;
  problem: string | null;
  loggedIn: boolean;
  onCancel: () => void;
  onContinue: () => void;
  onCloseProblem: () => void;
}) {
  const orderPath = success
    ? (loggedIn ? `/account/orders/${encodeURIComponent(success.orderNumber)}` : `/order-confirmation/${encodeURIComponent(success.orderNumber)}`)
    : "/account/orders";
  return (
    <>
      <Dialog open={confirm !== null} onOpenChange={(open) => { if (!open) onCancel(); }}>
        <DialogContent>
          {confirm === "cod" ? (
            <>
              <DialogHeader>
                <DialogTitle>Confirm your order</DialogTitle>
                <DialogDescription>{shipping ? 'You will pay on delivery.' : 'You will pay when you pick up your order.'}</DialogDescription>
              </DialogHeader>
              <p>Payment: {shipping ? 'Cash on Delivery' : 'Cash on Pickup'}</p>
              <p>Total: {totalLabel}</p>
              <DialogFooter>
                <button className="button button-quiet" type="button" onClick={onCancel}>Cancel</button>
                <button className="button" type="button" onClick={onContinue} disabled={continuing}>{continuing ? "Placing order…" : shipping ? "Place Shipping Order" : "Place Cash on Pickup Order"}</button>
              </DialogFooter>
            </>
          ) : null}
          {confirm === "etransfer" ? (
            <>
              <DialogHeader>
                <DialogTitle>Confirm E-Transfer Order</DialogTitle>
                <DialogDescription>After placing your order, you'll receive E-Transfer payment instructions by email. Once payment is sent, our team will manually verify it before your order is marked as Paid.</DialogDescription>
              </DialogHeader>
              <p>Total: {totalLabel}</p>
              <DialogFooter>
                <button className="button button-quiet" type="button" onClick={onCancel}>Cancel</button>
                <button className="button" type="button" onClick={onContinue} disabled={continuing}>{continuing ? "Placing order…" : "Continue"}</button>
              </DialogFooter>
            </>
          ) : null}
          {confirm === "card" ? (
            <>
              <DialogHeader>
                <DialogTitle>Confirm Card Payment</DialogTitle>
                <DialogDescription>Your card will be charged through Stripe.</DialogDescription>
              </DialogHeader>
              <p>Amount: {totalLabel}</p>
              <DialogFooter>
                <button className="button button-quiet" type="button" onClick={onCancel}>Cancel</button>
                <button className="button" type="button" onClick={onContinue}>Continue to Card Payment</button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
      <Dialog open={success !== null}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {success?.method === "card" ? "Payment successful" : success?.method === "etransfer" ? "Order created" : "Order placed successfully"}
            </DialogTitle>
            <DialogDescription>
              {success?.method === "etransfer"
                ? "Next step: Send the transfer and submit proof."
                : "Next step: We will process your order."}
            </DialogDescription>
          </DialogHeader>
          {success ? (
            <>
              <p>Order: {success.orderNumber}</p>
              <p>Payment: {success.method === "card" ? "Paid" : success.method === "etransfer" ? "Awaiting E-Transfer" : shipping ? "Cash on Delivery" : "Cash on Pickup"}</p>
            </>
          ) : null}
          <DialogFooter>
            <a className="button" href={orderPath}>View Order</a>
            <a className="button button-quiet" href="/account/orders">My Orders</a>
            <a className="button button-quiet" href="/shop">Continue Shopping</a>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={problem !== null} onOpenChange={(open) => { if (!open) onCloseProblem(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Order not completed</DialogTitle>
            <DialogDescription>{problem}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button className="button" type="button" onClick={onCloseProblem}>Close</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
