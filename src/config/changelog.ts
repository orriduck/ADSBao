// Product release history rendered by `/changelog`. Keep new releases in
// `CHANGELOG_RECENT`; older entries live in `changelogHistory.ts` so the
// PWA shell can cache the condensed recent release set. Each release has a `kind`
// ("feat" | "patch" | "breaking") and one concise user-facing summary. Keep
// detailed implementation notes in the PR, not the product UI.
//
// ONE ENTRY PER MINOR. Don't add a new entry for every patch. Fold each patch
// into the current minor's single rolling entry (update its `summary` and bump
// its `version` to the new patch number, e.g. v2.30.16 -> v2.30.17). The
// `version` keeps a patch digit ON PURPOSE: it must match `package.json` so the
// The version-update indicator's semver compare still fires on every release. Start a fresh
// entry only when the minor digit changes (a real feature / milestone).

export type LocalizedText = string | { en: string; zh: string };

export type ChangelogEntry = {
  version: string;
  kind: "feat" | "patch" | "breaking";
  title: LocalizedText;
  summary?: LocalizedText;
  highlights: LocalizedText[];
};

export type ChangelogLocalizedReleaseCopy = {
  title?: string;
  summary?: string;
  highlights?: string[];
};

export type ChangelogHistoryPayload = {
  releases: ChangelogEntry[];
  localizedReleaseCopy: Record<string, ChangelogLocalizedReleaseCopy>;
};

// Resolve a possibly-bilingual changelog field to a single string for the
// active locale. Historical entries store plain strings and pass through
// unchanged; { en, zh } entries pick the language, falling back to English.
export function resolveChangelogText(
  value: LocalizedText | undefined,
  locale: string,
): string {
  if (value == null) return "";
  if (typeof value === "string") return value;
  return locale === "zh-CN" ? value.zh : value.en;
}

export const CHANGELOG_INITIAL_LIMIT = 2;
export const CHANGELOG_PAGE_SIZE = 20;
export const CHANGELOG_TOTAL_COUNT = 83;

export const CHANGELOG_RECENT: ChangelogEntry[] = [
  {
    version: "v3.23.0",
    kind: "feat",
    title: {
      en: "Mobile secondary sheet, neutral cartography, and tactile Liquid Glass",
      zh: "移动端次级抽屉、中性单色地图与饱满液态玻璃工具栏",
    },
    summary: {
      en: "Mobile map views on airports, Here, and flight tracking now keep the live map open and unobstructed, pairing a plump top Liquid Glass context capsule with tactile iOS-scale bottom toolbars, circular buttons, and 16px search fields, while desktop toolbars and search controls scale to spacious 44px proportions. Tapping the top capsule or toolbar opens a two-detent Liquid Glass secondary sheet housing airport or flight overview data, soft-keyboard-aware flight search and top-layer filters, and smooth touch-scrollable traffic lists, automatically dismissing into a bottom-docked preview card when an aircraft, airport, or watching spot is selected. Airport, flight, list, settings, and focused preview cards now align metadata and external links along a single vertical keyline with concentric corner geometry, while both Light and Dark vector basemaps and live track overlays render in pure architectural neutral monochrome.",
      zh: "机场、当前位置（Here）与航班追踪的移动端主界面默认保持清爽全屏地图，搭配顶部饱满液态玻璃概览胶囊与 iOS 比例的底部工具栏、圆形按钮及 16px 搜索胶囊，桌面端浮动工具栏与搜索控件同步升级为舒展的 44px 比例。轻触顶部胶囊或底部入口即可展开双档位液态玻璃次级抽屉，集中承载机场或航班概览、适配软键盘高度的航班搜索与顶层筛选菜单，以及顺滑触控滚动的实时航班列表；点选航班、机场或拍机点后抽屉自动收起并在底部工具栏上方展示预览卡片。机场、航班、列表、设置与聚焦预览卡片全面统一垂直左基线与同心圆角几何比例，亮暗双模式矢量底图与实时航迹重构为纯粹建筑感中性单色灰阶。",
    },
    highlights: [],
  },
  {
    version: "v3.22.0",
    kind: "feat",
    title: {
      en: "Liquid Glass controls and segmented floating islands",
      zh: "液态玻璃工具栏与分段轻量悬浮岛",
    },
    summary: {
      en: "Restores a pure neutral grayscale palette across light and dark modes while reserving chromatic color for live aviation tracking and warnings. Desktop top-right and mobile bottom toolbars, menus, search fields, map settings, floating islands, and all focused preview and tracking cards now use unified Apple Liquid Glass via Glisse with optical bevel refraction and specular rims while retaining ADSBao's typography. Full-height sidebars are replaced by short, detached floating islands with open map gaps, capped virtualized lists, crisp live flight row contrast, and memoized glass chrome isolated from SSE traffic updates.",
      zh: "全站恢复纯净中性灰阶配色，适配亮色与暗色模式，仅在实时航空追踪与告警信号保留语义色彩。桌面右上与移动端底部浮动工具栏、菜单、搜索框、地图设置、悬浮岛及所有聚焦预览与追踪卡片全面接入 Glisse 苹果液态玻璃材质，呈现统一磨砂不透明度、光学边缘折射与高光倒角，并完整保留原有字体体系。全高侧栏重构为向下生长的短截悬浮岛，配合裸悬浮胶囊搜索框、限高虚拟化高对比航班列表与针对实时流渲染优化的玻璃组件缓存，大幅降低界面存在感并保持丝滑帧率。",
    },
    highlights: [],
  },
];

export const ADSBAO_LATEST_CHANGELOG_VERSION =
  CHANGELOG_RECENT[0]?.version || "v0.0.0";

export async function loadChangelogHistory(): Promise<ChangelogHistoryPayload> {
  const history = await import("./changelogHistory");
  return {
    releases: history.CHANGELOG_HISTORY,
    localizedReleaseCopy: history.CHANGELOG_HISTORY_ZH_COPY,
  };
}
