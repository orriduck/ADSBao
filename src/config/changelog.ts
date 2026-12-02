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
export const CHANGELOG_TOTAL_COUNT = 82;

export const CHANGELOG_RECENT: ChangelogEntry[] = [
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
  {
    version: "v3.21.9",
    kind: "feat",
    title: { en: "A view of Here", zh: "看见此刻所在" },
    summary: {
      en: "Here location cards find a photograph by place and region name, with geographic matching to avoid namesakes. Images share the airport and flight cards' quiet grayscale treatment and source link, adapt to both themes, and update as the resolved place changes. Missing imagery keeps the existing neutral card. A sage, gray-olive and warm-ivory palette adds identity inlays, clearer selected readings and a colored temperature scale, with matching dark materials and neutral action buttons. Here place names now use a stronger serif heading; the map shares the sage geography, and page chrome meets panels and the mobile map through a continuous top edge. The light map now draws arterial roads as dark lines over quiet blocks, with blue-gray water and pale-green parks; the arterial lines are now softer with a lighter casing. The light map now uses Google-style pale roads: yellow-tinted expressways, cream arterials and white side streets. Expressways now use a deeper yellow that stands apart from the arterials. The dark map mirrors the same Google-style tiers: amber expressways, mid-gray arterials and deep-gray side streets. The dark map is now dimmed into a night mood with muted amber, gray and near-background streets. Dark arterials are dimmed further so only the expressways stand out.",
      zh: "Here 位置卡片按地点与地区名称查找照片，并结合地理位置排除同名异地结果。图片沿用机场和航班卡片的低对比灰度背景与来源入口，适配亮暗主题，并随解析出的地点变化更新；无图时保留原有中性卡片。鼠尾草绿、灰橄榄与暖米白组成新的界面材质，强化身份嵌件、选中读数与温度刻度，暗色主题同步适配，普通按钮保留中性样式。Here 地名采用更有分量的衬线标题，地图同步灰绿地理配色，页面顶部与面板及移动地图柔和衔接。亮色地图改为深色干道线条配浅色街区，水面呈蓝灰色，公园为淡绿色；干道线条现已调淡，描边同步减弱。亮色地图改用谷歌式浅色道路：高速淡黄、干道米白、次路纯白。高速现改用更深的黄色，与干道区分更明显。暗色地图对应谷歌式层级：高速琥珀、干道中灰、次路深灰。暗色整体压暗为夜间氛围，道路只比背景略亮。暗色干道再压暗一级，仅高速保持辨识。",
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
