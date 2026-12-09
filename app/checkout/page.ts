import { formatTotal } from "../../lib/cart.ts";
import { emptyCouponStatus } from "../../lib/coupons.ts";

export const checkout = '<!doctype html><html lang="en"><meta charset="utf-8"><title>Northstar Supply · Checkout</title>' +
  '<style>*{box-sizing:border-box}body{margin:0;background:#f7f7f3;color:#20392d;font:18px system-ui}header{padding:26px 7vw;background:#e5eddf;font-weight:750}main{max-width:790px;margin:65px auto;padding:0 24px}h1{font-size:52px;margin:10px 0}section{margin-top:32px;padding:28px;border:1px solid #d9e1d5;border-radius:20px;background:white}form{display:flex;align-items:end;gap:12px}label{flex:1}input,button{display:block;padding:13px 16px;border:1px solid #91a394;border-radius:9px;font:inherit}input{width:100%;margin-top:8px}button{background:#20392d;color:white;cursor:pointer}p{color:#516357}</style>' +
  '<header>Northstar Supply</header><main><div>YOUR ORDER</div><h1>Checkout</h1><p>Your cart is empty.</p>' +
  '<section><h2>Order summary</h2><p id="total">Subtotal $0.00</p>' +
  '<form id="discount"><label>Coupon code<input id="coupon" name="coupon" placeholder="Enter code"></label><button id="apply-coupon" type="submit">Apply coupon</button></form><p id="notice" role="status"></p></section></main>' +
  '<script src="/checkout.js"></script></html>';

export function checkoutScript(buggy?: boolean) {
  const subtotal = buggy === undefined
    ? "(" + formatTotal.toString() + ")(total)"
    : buggy ? "total.toFixed(2)" : "(total ?? 0).toFixed(2)";
  return 'document.querySelector("#discount").addEventListener("submit", async event => {' +
    'event.preventDefault(); const coupon = document.querySelector("#coupon").value;' +
    'const response = await fetch("/api/apply-coupon", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ coupon }) });' +
    'const { total, message } = await response.json(); document.querySelector("#notice").textContent = message;' +
    'document.querySelector("#total").textContent = "Subtotal $" + ' + subtotal + '; });';
}

export function couponStatus(empty: boolean, buggy?: boolean) {
  if (!empty) return 200;
  return buggy === undefined ? emptyCouponStatus : buggy ? 500 : 422;
}
