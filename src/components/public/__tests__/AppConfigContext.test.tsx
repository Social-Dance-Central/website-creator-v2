import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AppConfigProvider, useAppConfig, useBuiltAppConfig } from "../AppConfigContext";
import type * as appConfigModule from "@/lib/public/app-config";
import { resolveAppConfig } from "@/lib/public/app-config";
import type { Page } from "@/types";

vi.mock("@/lib/public/app-config", async (importOriginal) => {
  const original = await importOriginal<typeof appConfigModule>();
  return { ...original, resolveAppConfig: vi.fn(original.resolveAppConfig) };
});

const page = { app_mode: true, app_install_banner: false, title: "Fest" } as Partial<Page>;

function Consumer({ id, of }: { id: string; of: Partial<Page> }) {
  const { app, plugins } = useAppConfig(of);
  return <span data-testid={id}>{`${String(app.enabled)}|${String(app.installBanner)}|${String(plugins.size)}`}</span>;
}

function Root({ children }: { children: React.ReactNode }) {
  const built = useBuiltAppConfig(page);
  return <AppConfigProvider value={built}>{children}</AppConfigProvider>;
}

describe("AppConfigContext", () => {
  it("resolves the page's app config once for every consumer of the same page object", () => {
    vi.mocked(resolveAppConfig).mockClear();
    render(
      <Root>
        <Consumer id="a" of={page} />
        <Consumer id="b" of={page} />
        <Consumer id="c" of={page} />
      </Root>,
    );
    expect(vi.mocked(resolveAppConfig)).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("a").textContent).toBe(screen.getByTestId("c").textContent);
    expect(screen.getByTestId("a").textContent).toMatch(/^true\|false\|/);
  });

  it("never serves another page's value: a copy of the page, or no provider, resolves its own", () => {
    vi.mocked(resolveAppConfig).mockClear();
    render(
      <Root>
        <Consumer id="copy" of={{ ...page, app_install_banner: true }} />
      </Root>,
    );
    expect(screen.getByTestId("copy").textContent).toMatch(/^true\|true\|/);
    render(<Consumer id="bare" of={{ title: "Site" }} />);
    expect(screen.getByTestId("bare").textContent).toMatch(/^false\|false\|0$/);
  });

  it("builds nothing without a page", () => {
    function Probe() {
      return <span data-testid="p">{useBuiltAppConfig(null) === null ? "null" : "built"}</span>;
    }
    render(<Probe />);
    expect(screen.getByTestId("p").textContent).toBe("null");
  });
});
