import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactElement,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Check, Minus } from "lucide-react";
import { Glass } from "glisse";
import GlassLens from "@/components/ui/glass-lens/GlassLens";
import { cn } from "@/lib/utils";
import {
  DROPDOWN_GAP,
  appendTypeahead,
  findTypeaheadMatch,
  initialActiveIndex,
  isNavigationKey,
  isTypeaheadKey,
  moveActiveIndex,
  resolveDropdownPlacement,
  TYPEAHEAD_RESET_MS,
} from "./dropdownModel";
import { createDropdownSpring, paintDropdownFrame } from "./glisseSpring";

export type DropdownItem = {
  id: string;
  label: ReactNode;
  /** Plain text for type-ahead and the accessible name. */
  textValue: string;
  icon?: ReactNode;
  detail?: ReactNode;
  trailing?: ReactNode;
  checked?: boolean | "mixed";
  disabled?: boolean;
  tone?: "header";
  indent?: boolean;
};

export type DropdownEntry = DropdownItem | "separator";

/**
 * single   — a select: listbox of options, closes on choice.
 * multiple — a checklist: menu of checkbox items, stays open.
 * action   — a menu of commands, some optionally radio-checked.
 */
export type DropdownMode = "single" | "multiple" | "action";

type DropdownTriggerProps = {
  ref: (node: HTMLElement | null) => void;
  type: "button";
  "aria-haspopup": "listbox" | "menu";
  "aria-expanded": boolean;
  "aria-controls": string | undefined;
  "data-state": "open" | "closed";
  onClick: () => void;
  onKeyDown: (event: ReactKeyboardEvent<HTMLElement>) => void;
};

type DropdownProps = {
  mode: DropdownMode;
  items: readonly DropdownEntry[];
  onSelect: (id: string) => void;
  label: string;
  renderTrigger?: (props: DropdownTriggerProps, open: boolean) => ReactElement;
  /** For a trigger rendered elsewhere, e.g. a Glisse toolbar button. */
  getAnchor?: () => HTMLElement | null;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  align?: "start" | "end";
  prefer?: "top" | "bottom";
  minWidth?: number;
  maxHeight?: number;
  className?: string;
};

type Phase = "closed" | "open" | "leaving";

const isItem = (entry: DropdownEntry): entry is DropdownItem =>
  entry !== "separator";

function indexOptions(entries: readonly DropdownEntry[]) {
  let next = 0;
  return entries.map((entry) => (entry === "separator" ? -1 : next++));
}

function itemRole(mode: DropdownMode, item: DropdownItem) {
  if (mode === "single") return "option";
  if (mode === "multiple") return "menuitemcheckbox";
  return item.checked === undefined ? "menuitem" : "menuitemradio";
}

export default function Dropdown({
  mode,
  items,
  onSelect,
  label,
  renderTrigger,
  getAnchor,
  open: controlledOpen,
  onOpenChange,
  align = "start",
  prefer = "bottom",
  minWidth = 200,
  maxHeight = 360,
  className,
}: DropdownProps) {
  const listId = useId();
  const triggerRef = useRef<HTMLElement | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const plateRef = useRef<HTMLSpanElement>(null);
  const plateLitRef = useRef(false);
  const springRef = useRef<ReturnType<typeof createDropdownSpring> | null>(null);
  const typeaheadRef = useRef({ query: "", at: 0 });
  const openIntentRef = useRef<"selected" | "first" | "last">("selected");

  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const wantOpen = controlledOpen ?? uncontrolledOpen;
  const [phase, setPhase] = useState<Phase>("closed");
  const [active, setActive] = useState(-1);
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  const setTriggerNode = useCallback((node: HTMLElement | null) => {
    triggerRef.current = node;
  }, []);

  const options = useMemo(() => items.filter(isItem), [items]);
  const enabled = useMemo(() => options.map((item) => !item.disabled), [options]);
  const selected = useMemo(
    () => options.map((item) => item.checked === true),
    [options],
  );
  const labels = useMemo(() => options.map((item) => item.textValue), [options]);

  const setOpen = useCallback(
    (next: boolean) => {
      if (controlledOpen === undefined) setUncontrolledOpen(next);
      onOpenChange?.(next);
    },
    [controlledOpen, onOpenChange],
  );

  const anchor = useCallback(
    () => getAnchor?.() ?? triggerRef.current,
    [getAnchor],
  );

  const restoreFocus = useCallback(() => {
    anchor()?.focus({ preventScroll: true });
  }, [anchor]);

  useEffect(() => {
    if (wantOpen) {
      setPortalTarget(anchor()?.closest("dialog") || document.body);
      setPhase("open");
      setActive(initialActiveIndex(enabled, selected, openIntentRef.current));
      openIntentRef.current = "selected";
    } else {
      setPhase((now) => (now === "open" ? "leaving" : now));
    }
    // Only the open request starts a session; later item changes keep the cursor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantOpen]);

  const mounted = phase !== "closed";

  const place = useCallback(() => {
    const card = cardRef.current;
    const list = listRef.current;
    const target = anchor();
    if (!card || !list || !target) return;
    const rect = target.getBoundingClientRect();
    const view = window.visualViewport;
    const placement = resolveDropdownPlacement({
      anchor: rect,
      viewport: {
        width: view?.width || window.innerWidth,
        height: view?.height || window.innerHeight,
        offsetTop: view?.offsetTop || 0,
      },
      contentHeight: list.scrollHeight,
      minWidth,
      align,
      prefer,
      maxHeight,
    });
    card.dataset.side = placement.side;
    card.style.width = `${placement.width}px`;
    card.style.left = `${placement.left}px`;
    card.style.top = placement.top === undefined ? "auto" : `${placement.top}px`;
    card.style.bottom =
      placement.bottom === undefined ? "auto" : `${placement.bottom}px`;
    // A transformed ancestor (a sheet dialog) becomes the fixed containing block.
    const drawn = card.getBoundingClientRect();
    const dx = drawn.left - placement.left;
    const dy =
      placement.top === undefined
        ? drawn.bottom - (rect.top - DROPDOWN_GAP)
        : drawn.top - placement.top;
    if (Math.abs(dx) > 0.5) card.style.left = `${placement.left - dx}px`;
    if (Math.abs(dy) > 0.5) {
      if (placement.top === undefined) {
        card.style.bottom = `${(placement.bottom ?? 0) + dy}px`;
      } else {
        card.style.top = `${placement.top - dy}px`;
      }
    }
    list.style.maxHeight = `${placement.maxHeight}px`;
    const originX =
      align === "end"
        ? `${Math.max(0, rect.right - placement.left - 20)}px`
        : `${Math.max(0, rect.left - placement.left + 20)}px`;
    const origin = `${originX} ${placement.side === "bottom" ? "0" : "100%"}`;
    surfaceRef.current?.style.setProperty("transform-origin", origin);
    list.style.transformOrigin = origin;
  }, [align, anchor, maxHeight, minWidth, prefer]);

  useLayoutEffect(() => {
    if (!mounted) return undefined;
    const card = cardRef.current;
    const surface = surfaceRef.current;
    const list = listRef.current;
    if (!card || !surface || !list) return undefined;
    place();
    paintDropdownFrame(surface, list, 0);
    const spring = createDropdownSpring(surface, list, () =>
      setPhase((now) => (now === "leaving" ? "closed" : now)),
    );
    springRef.current = spring;
    spring.open();
    const view = window.visualViewport;
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    view?.addEventListener("resize", place);
    view?.addEventListener("scroll", place);
    return () => {
      spring.stop();
      springRef.current = null;
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      view?.removeEventListener("resize", place);
      view?.removeEventListener("scroll", place);
    };
  }, [mounted, place]);

  useEffect(() => {
    if (phase === "open") springRef.current?.open();
    else if (phase === "leaving") springRef.current?.close();
  }, [phase]);

  useLayoutEffect(() => {
    if (phase === "open") place();
  }, [options.length, phase, place]);

  useEffect(() => {
    if (phase !== "open") return undefined;
    const dismiss = (event: Event) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (cardRef.current?.contains(target) || anchor()?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener("pointerdown", dismiss, true);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss, true);
      document.removeEventListener("focusin", dismiss);
    };
  }, [anchor, phase, setOpen]);

  const optionId = (index: number) => `${listId}-item-${index}`;

  useLayoutEffect(() => {
    if (phase !== "open" || active < 0) return;
    const row = document.getElementById(optionId(active));
    if (row && document.activeElement !== row) row.focus({ preventScroll: true });
    row?.scrollIntoView?.({ block: "nearest" });
    // optionId is derived from the stable listId.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, phase]);

  useLayoutEffect(() => {
    const plate = plateRef.current;
    const row = active >= 0 ? document.getElementById(optionId(active)) : null;
    if (!plate) return;
    if (!row || phase !== "open") {
      plate.style.opacity = "0";
      plateLitRef.current = false;
      return;
    }
    const first = !plateLitRef.current;
    plateLitRef.current = true;
    if (first) plate.style.transition = "none";
    plate.style.height = `${row.offsetHeight}px`;
    plate.style.transform = `translateY(${row.offsetTop}px)`;
    plate.style.opacity = "1";
    if (first) {
      void plate.offsetWidth;
      plate.style.transition = "";
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, phase, options]);

  const close = (focusTrigger: boolean) => {
    setOpen(false);
    if (focusTrigger) restoreFocus();
  };

  const choose = (index: number) => {
    const item = options[index];
    if (!item || item.disabled) return;
    if (mode === "multiple") {
      onSelect(item.id);
      return;
    }
    close(true);
    onSelect(item.id);
  };

  const onListKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close(true);
      return;
    }
    if (event.key === "Tab") {
      event.preventDefault();
      close(true);
      return;
    }
    if (isNavigationKey(event.key)) {
      event.preventDefault();
      setActive((current) => moveActiveIndex(enabled, current, event.key as never));
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      const typing = Date.now() - typeaheadRef.current.at < TYPEAHEAD_RESET_MS;
      if (event.key === " " && typing) return;
      choose(active);
      return;
    }
    if (isTypeaheadKey(event)) {
      typeaheadRef.current = appendTypeahead(typeaheadRef.current, event.key, Date.now());
      const match = findTypeaheadMatch(labels, enabled, typeaheadRef.current.query, active);
      if (match >= 0) setActive(match);
    }
  };

  const onTriggerKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      openIntentRef.current = event.key === "ArrowUp" && mode !== "single" ? "last" : "selected";
      if (!wantOpen) setOpen(true);
      else setActive(initialActiveIndex(enabled, selected, openIntentRef.current));
    }
  };

  const triggerProps: DropdownTriggerProps = {
    ref: setTriggerNode,
    type: "button",
    "aria-haspopup": mode === "single" ? "listbox" : "menu",
    "aria-expanded": wantOpen,
    "aria-controls": mounted ? listId : undefined,
    "data-state": wantOpen ? "open" : "closed",
    onClick: () => setOpen(!wantOpen),
    onKeyDown: onTriggerKeyDown,
  };

  const optionIndexes = indexOptions(items);
  const chosenId =
    mode === "multiple"
      ? undefined
      : items.filter(isItem).find((entry) => entry.checked === true)?.id;
  const rows = items.map((entry, entryIndex) => {
    if (entry === "separator") {
      return (
        <div
          key={`separator-${entryIndex}`}
          role="separator"
          className="lg-menu-separator"
        />
      );
    }
    const index = optionIndexes[entryIndex];
    const role = itemRole(mode, entry);
    const checkedAttr =
      role === "option"
        ? { "aria-selected": entry.checked === true }
        : role === "menuitem"
          ? {}
          : { "aria-checked": entry.checked === "mixed" ? ("mixed" as const) : entry.checked === true };
    const showCheckColumn = mode !== "action" || options.some((item) => item.checked !== undefined);
    return (
      <div
        key={entry.id}
        id={optionId(index)}
        role={role}
        tabIndex={-1}
        aria-disabled={entry.disabled || undefined}
        {...checkedAttr}
        className="lg-combobox-option adsbao-dropdown-option"
        data-active={index === active ? "" : undefined}
        data-checked={entry.checked === true ? "" : entry.checked === "mixed" ? "mixed" : undefined}
        data-tone={entry.tone}
        data-indent={entry.indent ? "" : undefined}
        onPointerMove={() => {
          if (!entry.disabled && active !== index) setActive(index);
        }}
        onClick={() => choose(index)}
      >
        {entry.icon ? (
          <span className="adsbao-dropdown-option__icon" aria-hidden="true">
            {entry.icon}
          </span>
        ) : null}
        <span className="adsbao-dropdown-option__copy">
          <span className="adsbao-dropdown-option__label">{entry.label}</span>
          {entry.detail ? (
            <span className="adsbao-dropdown-option__detail">{entry.detail}</span>
          ) : null}
        </span>
        {entry.trailing !== undefined ? (
          <span className="adsbao-dropdown-option__trailing">{entry.trailing}</span>
        ) : null}
        {showCheckColumn ? (
          <span className="adsbao-dropdown-option__check" aria-hidden="true">
            {entry.checked === true ? (
              <Check strokeWidth={2.2} />
            ) : entry.checked === "mixed" ? (
              <Minus strokeWidth={2.2} />
            ) : null}
          </span>
        ) : null}
      </div>
    );
  });

  return (
    <>
      {renderTrigger ? renderTrigger(triggerProps, wantOpen) : null}
      {mounted && portalTarget
        ? createPortal(
            <div
              ref={cardRef}
              className={cn("lg-combobox-card adsbao-dropdown", className)}
              data-phase={phase === "leaving" ? "leaving" : undefined}
              data-mode={mode}
            >
              <Glass
                ref={surfaceRef}
                variant="clear"
                data-glisse-refraction="on"
                aria-hidden="true"
                className="lg-menu-surface adsbao-dropdown__surface glass-solid"
              />
              <div
                ref={listRef}
                id={listId}
                role={mode === "single" ? "listbox" : "menu"}
                aria-label={label}
                className={cn(
                  "lg-combobox-list adsbao-dropdown__list",
                  chosenId !== undefined && "glass-lens-host",
                )}
                onKeyDown={onListKeyDown}
              >
                <span ref={plateRef} className="lg-menu-plate" aria-hidden="true" />
                {chosenId !== undefined ? (
                  <GlassLens
                    activeKey={chosenId}
                    selector='[aria-selected="true"], [role="menuitemradio"][aria-checked="true"]'
                  />
                ) : null}
                {rows}
              </div>
            </div>,
            portalTarget,
          )
        : null}
    </>
  );
}
