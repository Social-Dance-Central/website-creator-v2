/**
 * @file PanelList.tsx
 * @description Wraps a set of <PanelGroup>s into the editor's one-open-at-a-time
 * disclosure list. Owns the single-open + filter state, persists both to
 * localStorage under `editor:panel:<scope>:open` / `:filter`, renders the optional
 * 28px toolbar (filter field · collapse-all · primary action), and distributes open
 * state to its PanelGroup children via PanelGroupContext. Filtering matches
 * title+summary case-insensitively and auto-opens a lone match. ↑/↓ roves focus
 * between group headers.
 *
 * Chrome-only; reads `--chrome-*` tokens exclusively.
 */

import {
  isValidElement,
  useCallback,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Children } from "react";
import { ChevronsDownUp, ChevronsUpDown, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { PanelGroupProps } from "./PanelGroup";
import { PanelGroupContext } from "./panel-list-context";

export interface PanelListProps {
  /** Tab/detail scope — the localStorage key namespace. */
  scope: string;
  /** Group to open when nothing is persisted yet. */
  defaultOpen?: string;
  /** Show the filter + collapse-all toolbar. Default: true when 5+ groups. */
  toolbar?: boolean;
  /** Optional primary action rendered at the end of the toolbar row. */
  action?: ReactNode;
  className?: string;
  children: ReactNode; // PanelGroup elements
}

function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStored(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // localStorage unavailable (e.g. private mode / test env) — state stays in memory.
  }
}

/** Stable id for a PanelGroup child, mirroring PanelGroup's own `id ?? title`. */
function childId(props: PanelGroupProps): string {
  return props.id ?? props.title;
}

export function PanelList({
  scope,
  defaultOpen,
  toolbar,
  action,
  className,
  children,
}: PanelListProps) {
  const openKey = `editor:panel:${scope}:open`;
  const filterKey = `editor:panel:${scope}:filter`;

  const [openId, setOpenId] = useState<string | null>(() => {
    const stored = readStored(openKey);
    // "" is a sentinel for an explicit collapse-all (null) so it survives reload.
    if (stored === "") return null;
    return stored ?? defaultOpen ?? null;
  });
  const [filter, setFilter] = useState<string>(() => readStored(filterKey) ?? "");

  const listRef = useRef<HTMLDivElement>(null);

  const setOpen = useCallback(
    (next: string | null) => {
      setOpenId(next);
      writeStored(openKey, next === null ? "" : next);
    },
    [openKey],
  );

  const updateFilter = useCallback(
    (value: string) => {
      setFilter(value);
      writeStored(filterKey, value === "" ? null : value);
    },
    [filterKey],
  );

  // Enumerate PanelGroup children so we can filter + count them.
  const groups = useMemo(() => {
    return Children.toArray(children)
      .filter(
        (c): c is React.ReactElement<PanelGroupProps> =>
          isValidElement(c) && typeof (c.props as PanelGroupProps).title === "string",
      )
      .map((c) => ({
        element: c,
        id: childId(c.props),
        haystack: `${c.props.title} ${c.props.summary}`.toLowerCase(),
      }));
  }, [children]);

  const query = filter.trim().toLowerCase();
  const visible = query
    ? groups.filter((g) => g.haystack.includes(query))
    : groups;

  // A lone filter match auto-opens without disturbing the persisted open id.
  const loneMatch = query && visible.length === 1 ? visible[0] : undefined;
  const effectiveOpenId = loneMatch ? loneMatch.id : openId;

  const ctxValue = useMemo(
    () => ({
      isOpen: (id: string) => id === effectiveOpenId,
      toggle: (id: string) => { setOpen(effectiveOpenId === id ? null : id); },
    }),
    [effectiveOpenId, setOpen],
  );

  const showToolbar = toolbar ?? groups.length >= 5;

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    const headers = Array.from(
      listRef.current?.querySelectorAll<HTMLButtonElement>(
        "[data-slot=panel-group] > div > button[aria-expanded]",
      ) ?? [],
    );
    if (headers.length === 0) return;
    const active = document.activeElement;
    const idx = headers.findIndex((h) => h === active);
    if (idx === -1) return;
    e.preventDefault();
    const delta = e.key === "ArrowDown" ? 1 : -1;
    const next = headers[(idx + delta + headers.length) % headers.length];
    next?.focus();
  };

  const anyOpen = effectiveOpenId !== null;

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {showToolbar && (
        <div className="flex items-center gap-1.5">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-chrome-ink-3" />
            <Input
              value={filter}
              onChange={(e) => { updateFilter(e.target.value); }}
              placeholder="Filter settings"
              aria-label="Filter settings"
              className="h-7 pl-7 text-[12px]"
            />
          </div>
          <button
            type="button"
            onClick={() => { setOpen(anyOpen ? null : (groups[0]?.id ?? null)); }}
            aria-label={anyOpen ? "Collapse all" : "Expand first"}
            title={anyOpen ? "Collapse all" : "Expand first"}
            className="flex size-7 shrink-0 items-center justify-center rounded-chrome-sm border border-chrome-line text-chrome-ink-2 outline-none hover:bg-chrome-surface-3 focus-visible:ring-3 focus-visible:ring-chrome-ring"
          >
            {anyOpen ? (
              <ChevronsDownUp className="size-3.5" />
            ) : (
              <ChevronsUpDown className="size-3.5" />
            )}
          </button>
          {action}
        </div>
      )}
      <div ref={listRef} className="flex flex-col gap-1.5" onKeyDown={onKeyDown}>
        <PanelGroupContext.Provider value={ctxValue}>
          {visible.map((g) => g.element)}
        </PanelGroupContext.Provider>
      </div>
    </div>
  );
}
