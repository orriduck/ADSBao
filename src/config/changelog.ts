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
export const CHANGELOG_TOTAL_COUNT = 84;

export const CHANGELOG_RECENT: ChangelogEntry[] = [
  {
    version: "v3.24.0",
    kind: "feat",
    title: {
      en: "Redesigned Apple showcase home, soft dark Liquid Glass, and 120fps performance",
      zh: "Apple 展示级首页重构、暗色玻璃柔边与全站高帧率优化",
    },
    summary: {
      en: "Home discovery is redesigned as an Apple-style asymmetric showcase pairing a display headline, unified Liquid Glass command bar, quick-jump airport pills, and an interactive airspace radar scope with a three-card spotter row and 7:5 hub Bento matrix, while Changelog, About, and Backroom move to full-width natural document scrolling on mobile and centered editorial columns on desktop. Dark-mode Liquid Glass surfaces use a calm anodized obsidian rim sheen, and route, map, and inline loaders adopt a 12-spoke Apple radial activity pill with low-contrast diagonal liquid-sheen skeletons. Disabling heavy per-surface SVG displacement refraction, tuning blur radius, retiring the background photo animation wall, and reserving Liquid Glass strictly for floating chrome eliminates frame drops across both Home and live map views.",
      zh: "首页探索重构为 Apple 展示级非对称版式，将大标题、液态玻璃搜索指令栏、快捷机场胶囊与可交互空域雷达视窗同屏呈现，下方衔接三列观机热门卡片与 7:5 枢纽 Bento 矩阵；更新日志、关于与 Backroom 同步告别 320px 固定高度内滚框，升级为移动端全宽自然滚动与桌面端居中编辑版式。暗色液态玻璃全面调校为柔和曜石边缘光泽，页面与地图加载升级为 12 辐条 Apple 原生放射胶囊与流光骨架屏。通过关闭重负载 SVG 折射滤镜、收紧模糊半径、移除背景图片动画墙并将液态玻璃严格限定于悬浮交互层，彻底消除首页与实时地图的掉帧卡顿。",
    },
    highlights: [],
  },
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
