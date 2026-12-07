import { describe, it, expect } from "vitest";
import { connectorAsker } from "../connector-asker";

describe("connectorAsker", () => {
  it("knows Claude by its own return address, with or without the grant in the query", () => {
    expect(connectorAsker("https://claude.ai/api/mcp/auth_callback")).toEqual({ kind: "claude", host: "claude.ai" });
    expect(connectorAsker("https://claude.ai/api/mcp/auth_callback?code=abc&state=xyz")).toEqual({ kind: "claude", host: "claude.ai" });
  });

  it("knows an app on this computer by a loopback address on any port", () => {
    expect(connectorAsker("http://localhost:3118/callback")).toEqual({ kind: "local", host: "localhost" });
    expect(connectorAsker("http://127.0.0.1:54545/callback?code=abc")).toEqual({ kind: "local", host: "127.0.0.1" });
    expect(connectorAsker("http://[::1]:8000/cb")).toEqual({ kind: "local", host: "[::1]" });
  });

  it("takes nothing else for Claude, whatever the address is made to look like", () => {
    for (const address of [
      "https://claude.ai.example.org/api/mcp/auth_callback",
      "https://claude.ai@example.org/api/mcp/auth_callback",
      "https://example.org/claude.ai/api/mcp/auth_callback",
      "https://claude.ai/api/mcp/auth_callback/../other",
      "https://claude.ai/some/other/page",
      "http://claude.ai/api/mcp/auth_callback",
      "https://claude.ai:8443/api/mcp/auth_callback",
      "https://localhost.example.org/callback",
      "myapp://callback",
    ]) {
      expect(connectorAsker(address).kind, address).toBe("other");
    }
    expect(connectorAsker("https://claude.ai@example.org/api/mcp/auth_callback").host).toBe("example.org");
  });

  it("shows the text itself when it is not an address", () => {
    expect(connectorAsker("not an address")).toEqual({ kind: "other", host: "not an address" });
    expect(connectorAsker("")).toEqual({ kind: "other", host: "" });
  });
});
