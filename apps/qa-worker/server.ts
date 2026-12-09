import express from "express";
import { runCheckout } from "./runner.ts";

const app = express();
app.disable("x-powered-by");
let running = false;

app.post("/verify-stream", async (req, res) => {
  if (req.get("origin") || req.get("sec-fetch-site")) {
    res.sendStatus(403);
    return;
  }
  if (running) {
    res.status(409).send("A demo run is already active.");
    return;
  }
  running = true;
  const stop = new AbortController();
  res.once("close", () => stop.abort());
  res.set({ "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform" });
  res.flushHeaders();
  try {
    await runCheckout(event => res.write("id: " + event.id + "\ndata: " + JSON.stringify(event) + "\n\n"), stop.signal);
  } finally {
    running = false;
    res.end();
  }
});

app.listen(4000, "127.0.0.1", () => console.log("MergeGuard worker listening on 127.0.0.1:4000"));
