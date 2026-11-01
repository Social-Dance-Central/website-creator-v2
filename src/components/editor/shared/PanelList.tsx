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
import { useTranslation } from "react-i18next";
import { ChevronsDownUp, ChevronsUpDown, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { readStorageString, removeStorageItem, writeStorageString } from "@/lib/storage";
import type { PanelGroupProps } from "./PanelGroup";
import { PanelGroupContext } from "./panel-list-context";

export interface PanelListProps {
  /** Tab/detail scope — the localStorage key namespace. */
  scope: string;
  /** Show the filter + collapse-all toolbar. Default: true when 5+ groups, or
   * whenever a `language` chip is supplied (the translatable tabs always show the
   * row so the editing-language control is reachable). */
  toolbar?: boolean;
  /** Editing-language chip (board 30a) rendered between the filter field and the
   * collapse-all button on the translatable tabs. Its presence forces the toolbar. */
  language?: ReactNode;
  /** Optional primary action rendered at the end of the toolbar row. */
  action?: ReactNode;
  className?: string;
  children: ReactNode; // PanelGroup elements
}

function readStored(key: string): string | null {
  return readStorageString(key);
}

/** localStorage unavailable (e.g. private mode / test env) — state stays in memory. */
function writeStored(key: string, value: string | null): void {
  if (value === null) removeStorageItem(key);
  else writeStorageString(key, value);
}

/** Stable id for a PanelGroup child, mirroring PanelGroup's own `id ?? title`. */
function childId(props: PanelGroupProps): string {
  return props.id ?? props.title;
}

export function PanelList({
  scope,
  toolbar,
  language,
  action,
  className,
  children,
}: PanelListProps) {
  const { t } = useTranslation("editor");
  const openKey = `editor:panel:${scope}:open`;
  const filterKey = `editor:panel:${scope}:filter`;

  const [openId, setOpenId] = useState<string | null>(() => {
    const stored = readStored(openKey);
    // Default is fully collapsed: nothing opens until the user opens it (their
    // choice is then persisted). "" is the explicit collapse-all sentinel.
    if (stored === "" || stored === null) return null;
    return stored;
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

  const showToolbar = toolbar ?? (groups.length >= 5 || language != null);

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
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-chrome-ink-3" />
            <Input
              value={filter}
              onChange={(e) => { updateFilter(e.target.value); }}
              placeholder={t("Filter settings")}
              aria-label={t("Filter settings")}
              className="text-[13px]"
              // Inline height/left-padding beat the unlayered field-model rule in
              // chrome.css (which forces height:34 + padding-inline:10, clobbering
              // utility h-/pl-). 36px reads less compact; 34px left clears the icon.
              style={{ height: 36, minHeight: 36, paddingLeft: 34 }}
            />
          </div>
          {language}
          <button
            type="button"
            onClick={() => { setOpen(anyOpen ? null : (groups[0]?.id ?? null)); }}
            aria-label={anyOpen ? t("Collapse all") : t("Expand first")}
            title={anyOpen ? t("Collapse all") : t("Expand first")}
            className="flex size-9 shrink-0 items-center justify-center rounded-chrome-sm border border-chrome-secondary-line bg-chrome-secondary text-chrome-ink-2 outline-none hover:bg-chrome-secondary-hover focus-visible:ring-3 focus-visible:ring-chrome-ring"
          >
            {anyOpen ? (
              <ChevronsDownUp className="size-4" />
            ) : (
              <ChevronsUpDown className="size-4" />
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
