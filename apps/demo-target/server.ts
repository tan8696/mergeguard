import { createServer } from "node:http";
import { pathToFileURL } from "node:url";

import { checkout, checkoutScript, couponStatus } from "../../app/checkout/page.ts";

export function createDemoServer(buggy?: boolean) {
  const script = checkoutScript(buggy);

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
        res.writeHead(couponStatus(empty, buggy), { "Content-Type": "application/json" })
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
  createDemoServer(process.env.DEMO_MODE === "clean" ? false : undefined).listen(3001, "127.0.0.1", () => {
    console.log("Checkout fixture at http://127.0.0.1:3001/checkout");
  });
}
