import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  WRISTBAND_ALPHABET,
  WRISTBAND_ID_PATTERN,
  generateWristbandId,
  isWristbandId,
  normalizeWristbandId,
  parseWristbandScan,
  wristbandCheckChar,
  wristbandProfilePath,
  wristbandQrText,
} from "../wristband-id";

const BODY = "7K3M9QX";
const ID = BODY + wristbandCheckChar(BODY);

describe("wristband id format", () => {
  it("uses the Crockford alphabet (no I, L, O, U)", () => {
    expect(WRISTBAND_ALPHABET).toHaveLength(32);
    expect(WRISTBAND_ALPHABET).not.toMatch(/[ILOU]/);
    expect(WRISTBAND_ID_PATTERN.test(ID)).toBe(true);
    expect(WRISTBAND_ID_PATTERN.test("7K3M9QXU")).toBe(false);
  });

  it("generates ids that validate, from any byte source", () => {
    for (let i = 0; i < 200; i += 1) {
      const id = generateWristbandId();
      expect(id).toMatch(WRISTBAND_ID_PATTERN);
      expect(normalizeWristbandId(id)).toBe(id);
    }
    const fixed = generateWristbandId((n) => new Uint8Array(n).fill(255));
    expect(fixed).toBe("ZZZZZZZ" + wristbandCheckChar("ZZZZZZZ"));
  });

  it("the check character catches every single-character substitution", () => {
    for (let pos = 0; pos < 7; pos += 1) {
      for (const ch of WRISTBAND_ALPHABET) {
        if (ch === ID[pos]) continue;
        const mutated = ID.slice(0, pos) + ch + ID.slice(pos + 1);
        expect(normalizeWristbandId(mutated)).toBeNull();
      }
    }
    expect(normalizeWristbandId(ID.slice(0, 7) + (ID[7] === "0" ? "1" : "0"))).toBeNull();
  });

  it("normalises typed input: case, spacing, hyphens and the I/L/O aliases", () => {
    const body = "1A0B2C3";
    const id = body + wristbandCheckChar(body);
    expect(normalizeWristbandId(` ${id.toLowerCase()} `)).toBe(id);
    expect(normalizeWristbandId("la0b-2c3" + id.charAt(7))).toBe(id);
    expect(normalizeWristbandId("IAOB 2C3" + id.charAt(7))).toBe(id);
    expect(isWristbandId(id)).toBe(true);
    expect(isWristbandId("")).toBe(false);
    expect(isWristbandId("7K3M9Q")).toBe(false);
    expect(isWristbandId(ID + "A")).toBe(false);
  });

  it("wristbandCheckChar refuses the wrong length or alphabet", () => {
    expect(() => wristbandCheckChar("ABC")).toThrow(/7 characters/);
    expect(() => wristbandCheckChar("ABCDEFU")).toThrow(/invalid/);
  });
});

describe("parseWristbandScan", () => {
  it("extracts the id from the profile link in any case, with or without a trailing slash", () => {
    expect(parseWristbandScan(`https://social.example.com/${ID}`)).toEqual({ id: ID, kind: "url", host: "social.example.com" });
    expect(parseWristbandScan(`HTTPS://SOCIAL.EXAMPLE.COM/${ID}/`)).toEqual({ id: ID, kind: "url", host: "social.example.com" });
    expect(parseWristbandScan(`http://localhost:8080/${ID.toLowerCase()}?utm=qr#x`)?.id).toBe(ID);
    expect(parseWristbandScan(`https://social.example.com/w/${ID}`)?.id).toBe(ID);
  });

  it("accepts a bare code", () => {
    expect(parseWristbandScan(ID.toLowerCase())).toEqual({ id: ID, kind: "code" });
    expect(parseWristbandScan(`${ID.slice(0, 4)}-${ID.slice(4)}`)).toEqual({ id: ID, kind: "code" });
  });

  it("rejects links with other paths, bad ids, or structure that is not a code", () => {
    expect(parseWristbandScan("https://social.example.com/")).toBeNull();
    expect(parseWristbandScan("https://social.example.com/schedule")).toBeNull();
    expect(parseWristbandScan(`https://social.example.com/x/${ID}`)).toBeNull();
    expect(parseWristbandScan(`https://social.example.com/${ID}/edit`)).toBeNull();
    expect(parseWristbandScan(`https://social.example.com/${ID.slice(0, 7)}${ID[7] === "0" ? "1" : "0"}`)).toBeNull();
    expect(parseWristbandScan("https://[bad")).toBeNull();
    expect(parseWristbandScan("https://social.example.com/%E0%A4%A")).toBeNull();
    expect(parseWristbandScan(`mailto:${ID}@x`)).toBeNull();
    expect(parseWristbandScan(`WIFI:S:${ID};;`)).toBeNull();
    expect(parseWristbandScan("")).toBeNull();
    expect(parseWristbandScan("hello world")).toBeNull();
  });

  it("restricts links to the given hosts when asked, but never bare codes", () => {
    const hosts = ["social.example.com"];
    expect(parseWristbandScan(`https://SOCIAL.example.com/${ID}`, { hosts })?.id).toBe(ID);
    expect(parseWristbandScan(`https://evil.example.net/${ID}`, { hosts })).toBeNull();
    expect(parseWristbandScan(ID, { hosts })?.id).toBe(ID);
  });
});

describe("profile link", () => {
  it("builds the path and the uppercase QR payload", () => {
    expect(wristbandProfilePath(ID)).toBe(`/${ID}`);
    const text = wristbandQrText("https://social.example.com/", ID);
    expect(text).toBe(`HTTPS://SOCIAL.EXAMPLE.COM/${ID}`);
    // QR alphanumeric mode character set.
    expect(text).toMatch(/^[0-9A-Z $%*+\-./:]+$/);
    expect(parseWristbandScan(text)?.id).toBe(ID);
  });
});

describe("the exported server.js mirror", () => {
  it("agrees with this module on generated ids, aliases, case and bad check characters", () => {
    // The profile route in the exported server carries its own copy of the id rules
    // (it cannot import this module). Evaluate that block and compare.
    const template = readFileSync(join(process.cwd(), "server/worker/templates/server/wristband-profile.mjs"), "utf8");
    const start = template.indexOf("// ---WRISTBAND_PROFILE_START---");
    const end = template.indexOf("// ---WRISTBAND_PROFILE_END---");
    expect(start).toBeGreaterThan(0);
    // eslint-disable-next-line @typescript-eslint/no-implied-eval -- our own template source
    const serverNormalize = new Function(`${template.slice(start, end)}\nreturn normalizeWristbandId;`)() as (raw: string) => string;
    for (let i = 0; i < 200; i += 1) {
      const id = generateWristbandId();
      const typed = id.toLowerCase().replace(/1/g, "l").replace(/0/g, "o");
      expect(serverNormalize(id)).toBe(id);
      expect(serverNormalize(typed)).toBe(normalizeWristbandId(typed));
      const wrong = id.slice(0, 7) + (id.charAt(7) === "0" ? "1" : "0");
      expect(serverNormalize(wrong)).toBe("");
      expect(normalizeWristbandId(wrong)).toBeNull();
    }
    expect(serverNormalize("partners")).toBe("");
  });
});
