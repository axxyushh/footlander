import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync } from "node:fs";
import { mkdir, readFile, rename, stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fetchWithRetry } from "../fetch";

export { fetchWithRetry };

const ROOT = path.resolve(process.env.DATA_DIR ?? ".data");

/** Downloads once into the git-ignored data folder. The temp name keeps half a file from being reused. */
export async function download(url: string, relative: string, refresh = false): Promise<string> {
  const target = path.join(ROOT, relative);
  if (!refresh && existsSync(target)) return target;
  await mkdir(path.dirname(target), { recursive: true });
  const res = await fetchWithRetry(url);
  if (!res.ok || !res.body) throw new Error(`Could not download ${url}: ${res.status}`);
  const temp = `${target}.${process.pid}.part`;
  await pipeline(Readable.fromWeb(res.body as Parameters<typeof Readable.fromWeb>[0]), createWriteStream(temp));
  await rename(temp, target);
  return target;
}

export async function sha256File(file: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const part of createReadStream(file)) hash.update(part as Buffer);
  return hash.digest("hex");
}

export const sha256 = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
export const fileSize = async (file: string) => (await stat(file)).size;
export const readJson = async <T>(file: string) => JSON.parse(await readFile(file, "utf8")) as T;
