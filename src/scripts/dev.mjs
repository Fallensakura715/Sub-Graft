import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const serverPath = fileURLToPath(new URL("../server/server.mjs", import.meta.url));
const vitePath = fileURLToPath(new URL("../../node_modules/vite/bin/vite.js", import.meta.url));
const children = [];
let stopping = false;

function stop(code, signal = "SIGTERM") {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) {
    if (child.exitCode === null) child.kill(signal);
  }
}

function run(script, args, env = process.env) {
  const child = spawn(process.execPath, [script, ...args], { env, stdio: "inherit" });
  children.push(child);
  child.once("error", (error) => {
    console.error(error);
    stop(1);
  });
  child.once("exit", (code) => {
    if (!stopping) stop(code ?? 1);
  });
}

process.on("SIGINT", () => stop(130, "SIGINT"));
process.on("SIGTERM", () => stop(143, "SIGTERM"));

run(serverPath, [], { ...process.env, HOST: "127.0.0.1", PORT: "3211" });
run(vitePath, ["--host", "127.0.0.1", "--port", "3210"]);
