import { createServer } from "node:http";
import { pathToFileURL } from "node:url";

const checkout = '<!doctype html><html lang="en"><meta charset="utf-8"><title>Northstar Supply · Checkout</title>' +
  '<style>*{box-sizing:border-box}body{margin:0;background:#f7f7f3;color:#20392d;font:18px system-ui}header{padding:26px 7vw;background:#e5eddf;font-weight:750}main{max-width:790px;margin:65px auto;padding:0 24px}h1{font-size:52px;margin:10px 0}section{margin-top:32px;padding:28px;border:1px solid #d9e1d5;border-radius:20px;background:white}form{display:flex;align-items:end;gap:12px}label{flex:1}input,button{display:block;padding:13px 16px;border:1px solid #91a394;border-radius:9px;font:inherit}input{width:100%;margin-top:8px}button{background:#20392d;color:white;cursor:pointer}p{color:#516357}</style>' +
  '<header>Northstar Supply</header><main><div>YOUR ORDER</div><h1>Checkout</h1><p>Your cart is empty.</p>' +
  '<section><h2>Order summary</h2><p id="total">Subtotal $0.00</p>' +
  '<form id="discount"><label>Coupon code<input id="coupon" name="coupon" placeholder="Enter code"></label><button id="apply-coupon" type="submit">Apply coupon</button></form><p id="notice" role="status"></p></section></main>' +
  '<script src="/checkout.js"></script></html>';

export function createDemoServer(buggy = true) {
  const subtotal = buggy ? "total.toFixed(2)" : "(total ?? 0).toFixed(2)";
  const script = 'document.querySelector("#discount").addEventListener("submit", async event => {' +
    'event.preventDefault(); const coupon = document.querySelector("#coupon").value;' +
    'const response = await fetch("/api/apply-coupon", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ coupon }) });' +
    'const { total, message } = await response.json(); document.querySelector("#notice").textContent = message;' +
    'document.querySelector("#total").textContent = "Subtotal $" + ' + subtotal + '; });';

  return createServer(async (req, res) => {
    const path = req.url;
    if (req.method === "GET" && path === "/checkout") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(checkout);
    } else if (req.method === "GET" && path === "/checkout.js") {
      res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8" }).end(script);
    } else if (req.method === "GET" && path === "/favicon.ico") {
      res.writeHead(204).end();
    } else if (req.method === "POST" && path === "/api/apply-coupon") {
      let body = "";
      try {
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 1024) return void res.writeHead(413).end();
        }
        const { coupon } = JSON.parse(body);
        if (typeof coupon !== "string") return void res.writeHead(400).end();
        const empty = !coupon.trim();
        res.writeHead(empty ? (buggy ? 500 : 422) : 200, { "Content-Type": "application/json" })
          .end(JSON.stringify({ total: null, message: empty ? "Enter a coupon code." : "Coupon applied." }));
      } catch {
        res.writeHead(400).end();
      }
    } else {
      res.writeHead(404).end("Open /checkout");
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createDemoServer(process.env.DEMO_MODE !== "clean").listen(3001, "127.0.0.1", () => {
    console.log("Checkout fixture at http://127.0.0.1:3001/checkout");
  });
}
