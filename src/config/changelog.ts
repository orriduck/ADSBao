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
export const CHANGELOG_TOTAL_COUNT = 85;

export const CHANGELOG_RECENT: ChangelogEntry[] = [
  {
    version: "v3.25.30",
    kind: "feat",
    title: {
      en: "Immersive aviation cinema showcase across Home, About, and Backroom",
      zh: "全站沉浸式航空影像展示页（首页、关于与 Backroom）并精简导航",
    },
    summary: {
      en: "Home, About, and Backroom are redesigned as full-bleed Apple PROLED-inspired cinema showcases anchored by color-graded, locally hosted aviation film montages and off-screen-paused hardware-decoded playback. Home introduces a three-act structure with a full-viewport aviation montage hero, floating Liquid Glass command dock, an interactive highlights film carousel with Apple pill progress controls, and a filterable global airspace hub stage. About upgrades to a 21:9 twilight cinema banner, spec triptych, and filterable open-data card grid, Backroom adopts an interactive split-stage architecture explorer with a flight-deck cinema banner, the standalone Changelog route and navigation icon are retired, toggling the desktop map sidebar animates smoothly without jumping the map camera, and the sidebar telemetry strip is organized into a clean two-column grid with FlightAware and Flightradar24 logo links.",
      zh: "首页、关于与 Backroom 全面重构为参考 Apple PROLED 风格的全幅航空影像展示页，内置本地托管、电影调色且支持离屏自动暂停的实拍混剪影片。首页采用三幕式结构：全视口黑场航空混剪剧场与底部悬浮液态玻璃指令栏、带胶囊进度条的交互式亮点影片轮播，以及支持分类筛选的全球空域探索舞台；关于页升级为 21:9 暮色航空头图、规格三联卡片与可筛选数据源网格，Backroom 升级为驾驶舱进近头图与交互式分栏架构舞台，并彻底移除了更新日志页面与导航入口；同时桌面端地图侧栏的收起/展开升级为平滑动效且不再触发地图视角跳变，侧栏状态栏升级为规整双列网格并配以 FlightAware / Flightradar24 品牌 Logo 入口。",
    },
    highlights: [],
  },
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
