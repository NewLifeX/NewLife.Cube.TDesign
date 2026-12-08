/**
 * 列表图表：入口探测、地图注册与 option 归一（SPA-30r）。
 *
 * 约定：
 * - 列表页挂载时探测 `{prefix}/charts`，无数据不显示图表按钮，避免每个列表多一个空入口；
 * - `series.type=map` 的图表使用仓库内自带的离线中国地图 GeoJSON 渲染，不引用任何在线地图服务；
 * - 地区库给「北京市」「内蒙古自治区」，GeoJSON 用「北京」「内蒙古」，数据侧统一归一为简称；
 * - 地图上的城市散点按经纬度打点，只需把 `[lng, lat]` 透传给散点系列。
 *
 * 归一后的 option 会被 ECharts 直接消费：保留后端下发的全部既有属性，只在需要时补齐
 * `geo` 组件（散点系列依赖 `coordinateSystem=geo, geoIndex=0` 找到地图）。
 */
/** 中国地图注册名。与后端 `series.map`、散点 `geoIndex` 对应 */
export const CHINA_MAP_NAME = 'china';

/** 省份简称 → 行政区划全称 */
const PROVINCE_ALIAS: Record<string, string> = {
  北京: '北京市',
  天津: '天津市',
  上海: '上海市',
  重庆: '重庆市',
  河北: '河北省',
  山西: '山西省',
  辽宁: '辽宁省',
  吉林: '吉林省',
  黑龙江: '黑龙江省',
  江苏: '江苏省',
  浙江: '浙江省',
  安徽: '安徽省',
  福建: '福建省',
  江西: '江西省',
  山东: '山东省',
  河南: '河南省',
  湖北: '湖北省',
  湖南: '湖南省',
  广东: '广东省',
  海南: '海南省',
  四川: '四川省',
  贵州: '贵州省',
  云南: '云南省',
  陕西: '陕西省',
  甘肃: '甘肃省',
  青海: '青海省',
  台湾: '台湾省',
  内蒙古: '内蒙古自治区',
  广西: '广西壮族自治区',
  西藏: '西藏自治区',
  宁夏: '宁夏回族自治区',
  新疆: '新疆维吾尔自治区',
  香港: '香港特别行政区',
  澳门: '澳门特别行政区',
};

/**
 * 把地区名称统一成简称，供地图数据与 GeoJSON 对照。
 *
 * @param name 地区名（全称、简称均可）
 * @returns 简称；无法识别时原样返回
 */
export function toProvinceShortName(name: string | null | undefined): string {
  const text = String(name ?? '').trim();
  if (!text) return text;

  const short = text.replace(/(特别行政区|维吾尔自治区|壮族自治区|回族自治区|自治区|省|市)$/u, '');
  if (PROVINCE_ALIAS[short]) return short;
  if (PROVINCE_ALIAS[text]) return text;
  return short || text;
}

/** 图表项：后端 `charts` 返回的就是 ECharts option 本身 */
export type ChartOption = Record<string, unknown>;

/** 图表列表是否为空（依据 /charts 返回值判断入口是否出现） */
export function hasChartData(list: unknown): boolean {
  return Array.isArray(list) && list.length > 0;
}

/** 从图表项中取 option：兼容 `{ title, option }` 包装与裸 option 两种形态 */
export function chartOptionOf(item: unknown): ChartOption {
  if (!item || typeof item !== 'object') return {};
  const record = item as Record<string, unknown>;
  const wrapped = record.option;
  if (wrapped && typeof wrapped === 'object' && !Array.isArray(wrapped)) return wrapped as ChartOption;
  return record;
}

/** 取 series 数组 */
function seriesOf(option: ChartOption): Array<Record<string, unknown>> {
  const series = option.series;
  if (Array.isArray(series)) return series as Array<Record<string, unknown>>;
  if (series && typeof series === 'object') return [series as Record<string, unknown>];
  return [];
}

/**
 * option 是否含地图图表（`series.type=map`）。
 *
 * @param option ECharts option
 * @returns 是否含地图系列
 */
export function hasMapSeries(option: ChartOption): boolean {
  return seriesOf(option).some((one) => String(one.type ?? '') === 'map');
}

/**
 * 图表列表里是否任一含地图系列。
 *
 * @param list /charts 返回值
 * @returns 是否需要注册离线地图
 */
export function chartListHasMap(list: unknown): boolean {
  if (!Array.isArray(list)) return false;
  return list.some((item) => hasMapSeries(chartOptionOf(item)));
}

/**
 * 为地图 option 补齐 geo 组件，使 `coordinateSystem=geo` 的散点系列能落到地图坐标系。
 *
 * 后端区域图表的地图系列已自带 `map: 'china'`，散点系列用 `geoIndex = 0` 引用 geo 组件；
 * option 缺少 geo 时散点不会绘制，这里按地图系列的中心/缩放/漫游配置补一个同源 geo。
 *
 * @param option ECharts option
 * @returns 已补齐 geo 的新 option；非地图 option 原样返回
 */
export function ensureGeoComponent(option: ChartOption): ChartOption {
  const series = seriesOf(option);
  const mapSeries = series.find((one) => String(one.type ?? '') === 'map');
  if (!mapSeries) return option;

  const needsGeo = series.some(
    (one) => String(one.coordinateSystem ?? '') === 'geo' || String(one.type ?? '') === 'scatter',
  );
  if (!needsGeo || option.geo) return option;

  const geo: Record<string, unknown> = {
    map: String(mapSeries.map ?? CHINA_MAP_NAME),
    roam: mapSeries.roam ?? true,
    zoom: mapSeries.zoom ?? 1.2,
    center: mapSeries.center,
    label: { show: false },
    itemStyle: mapSeries.itemStyle ?? { areaColor: '#f5f5f5', borderColor: '#cccccc' },
    emphasis: { label: { show: true } },
  };
  if (geo.center === undefined) delete geo.center;
  return { ...option, geo };
}

/**
 * 地图数据对齐 GeoJSON 简称（不改动非地图系列）。
 *
 * @param option ECharts option
 * @returns 地图系列数据已完成简称归一的新 option；非地图 option 原样返回
 */
export function normalizeMapData(option: ChartOption): ChartOption {
  const series = seriesOf(option);
  if (!series.some((one) => String(one.type ?? '') === 'map')) return option;

  const next = series.map((one) => {
    if (String(one.type ?? '') !== 'map' || !Array.isArray(one.data)) return one;
    return {
      ...one,
      data: (one.data as Array<Record<string, unknown>>).map((row) => ({
        ...row,
        name: toProvinceShortName(String(row?.name ?? '')),
      })),
    };
  });
  return { ...option, series: next };
}

/**
 * 把后端图表 option 归一为可直接渲染的 option。
 *
 * @param item /charts 中的一项
 * @returns 归一后的 option
 */
export function prepareChartOption(item: unknown): ChartOption {
  const option = chartOptionOf(item);
  if (!hasMapSeries(option)) return option;
  return ensureGeoComponent(normalizeMapData(option));
}

/** 中国 GeoJSON 缓存，同一会话只加载一次 */
let chinaGeoPromise: Promise<unknown> | null = null;

/** 地图是否已注册到 ECharts 全局（失败后允许重试） */
let chinaRegistered = false;

/**
 * 加载本地离线中国地图 GeoJSON。
 *
 * @returns GeoJSON 对象
 */
export function loadChinaGeoJson(): Promise<unknown> {
  if (!chinaGeoPromise) {
    chinaGeoPromise = import('@/assets/geojson/china.json').then((mod) => (mod as { default?: unknown }).default ?? mod);
  }
  return chinaGeoPromise;
}

/**
 * 注册离线中国地图。GeoJSON 随包发布，不依赖任何在线地图服务。
 *
 * 注册函数必须由调用方注入（`echarts.registerMap`），缺失时抛错而不是静默吞掉，
 * 调用处据此显示占位提示，避免图表白屏且没有任何业务提示。
 *
 * @param register 地图注册函数（`echarts.registerMap`）
 * @returns 是否发生了注册（已注册过返回 false）
 * @throws 缺少注册函数或 GeoJSON 加载失败时抛出
 */
export async function ensureChinaMap(
  register: ((name: string, geo: never) => void) | null | undefined,
): Promise<boolean> {
  if (chinaRegistered) return false;
  if (typeof register !== 'function') throw new Error('registerMap is unavailable');
  const geo = await loadChinaGeoJson();
  register(CHINA_MAP_NAME, geo as never);
  chinaRegistered = true;
  return true;
}

/** 重置地图注册状态（测试与「重试」按钮使用） */
export function resetChinaMapState(): void {
  chinaRegistered = false;
  chinaGeoPromise = null;
}

/**
 * 图表渲染失败占位：地图注册/渲染失败时替代空白画布，给出业务提示。
 *
 * @param message 失败原因（调用处传入已翻译文案）
 * @returns 可直接 setOption 的 ECharts option
 */
export function chartPlaceholder(message: string): ChartOption {
  return {
    graphic: {
      type: 'text',
      left: 'center',
      top: 'middle',
      style: { text: message, fill: '#909399', fontSize: 14 },
    },
  };
}

/**
 * 统计行/日志页等场景的「结论」判定：成功/失败样式的语义化取值。
 *
 * @param value 原始字段值（布尔、数字、字符串）
 * @returns 'success' | 'danger' | '' 
 */
export function conclusionTone(value: unknown): 'success' | 'danger' | '' {
  if (value === true || value === 1 || value === '1') return 'success';
  if (value === false || value === 0 || value === '0') return 'danger';
  const text = String(value ?? '').trim().toLowerCase();
  if (!text) return '';
  if (['true', 'success', 'ok', 'succeed', 'succeeded', '成功', '通过'].includes(text)) return 'success';
  if (['false', 'fail', 'failed', 'error', '失败', '异常'].includes(text)) return 'danger';
  return '';
}
