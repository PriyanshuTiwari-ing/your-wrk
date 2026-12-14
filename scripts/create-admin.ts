/**
 * Creates the first admin account. Run by hand: `npm run admin:create`. There is no public sign-up, so this
 * (or an existing admin, through the admin plugin) is the only way an account comes to exist.
 *
 * Uses Better Auth's server API, which allows `createUser` without a session when it is called from code
 * rather than over HTTP. Refuses when an admin already exists, unless `--force-additional` is passed.
 * The password is read without echo, asked for twice, and is never printed or logged. When stdin is not a
 * terminal, it reads email, password and confirmation from three lines (for scripted setup).
 *
 * Needs the server environment (.env.local): the app's DATABASE_URL_AUTH, BETTER_AUTH_SECRET and the rest.
 */
import { existsSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";

const MIN_PASSWORD = 12;
const MAX_PASSWORD = 128;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function fail(message: string): never {
  console.error(`admin:create: ${message}`);
  process.exit(1);
}

/** Reads one line from the terminal without echoing it. */
function readHidden(prompt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    stdout.write(prompt);
    let value = "";
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    const finish = (error?: Error) => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.removeListener("data", onData);
      stdout.write("\n");
      if (error) reject(error);
      else resolve(value);
    };
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === "\r" || char === "\n") { finish(); return; }
        if (char === "\u0003") { finish(new Error("cancelled")); return; }
        if (char === "\u007f" || char === "\b") value = value.slice(0, -1);
        else if (char >= " ") value += char;
      }
    };
    stdin.on("data", onData);
  });
}

async function readCredentials(): Promise<{ email: string; password: string }> {
  if (!stdin.isTTY) {
    const lines: string[] = [];
    for await (const line of createInterface({ input: stdin })) lines.push(line);
    const [email = "", password = "", confirm = ""] = lines;
    if (password !== confirm) fail("the two passwords do not match.");
    return { email: email.trim().toLowerCase(), password };
  }
  const rl = createInterface({ input: stdin, output: stdout });
  const email = (await rl.question("Email: ")).trim().toLowerCase();
  rl.close();
  const password = await readHidden("Password (12 to 128 characters, not shown): ");
  const confirm = await readHidden("Repeat the password: ");
  if (password !== confirm) fail("the two passwords do not match.");
  return { email, password };
}

async function main(): Promise<void> {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const forceAdditional = process.argv.includes("--force-additional");

  // Loaded after the environment file: both modules read the configuration when they are imported.
  const [{ eq }, { authDb }, { user }, { auth }] = await Promise.all([
    import("drizzle-orm"),
    import("@/server/db/client"),
    import("@/server/db/schema/auth"),
    import("@/server/auth/auth"),
  ]);

  const existing = await authDb.select({ id: user.id }).from(user).where(eq(user.role, "admin")).limit(1);
  if (existing.length > 0 && !forceAdditional) {
    fail("an admin already exists. Pass --force-additional to create another.");
  }

  const { email, password } = await readCredentials();
  if (!EMAIL.test(email) || email.length > 254) fail("that is not a valid email address.");
  if (password.length < MIN_PASSWORD || password.length > MAX_PASSWORD) {
    fail(`the password must be ${MIN_PASSWORD} to ${MAX_PASSWORD} characters.`);
  }

  try {
    await auth.api.createUser({ body: { email, password, name: email.split("@")[0] ?? "Admin", role: "admin" } });
  } catch (error) {
    // The code only: never the request, and never anything that could carry the password.
    const code = (error as { body?: { code?: string } }).body?.code;
    fail(`could not create the admin (${code ?? (error instanceof Error ? error.name : "error")}).`);
  }
  console.log("admin created");
}

main().then(
  () => process.exit(0),
  () => fail("unexpected error."),
);
