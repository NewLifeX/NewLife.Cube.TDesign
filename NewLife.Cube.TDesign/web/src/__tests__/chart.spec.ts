import { describe, expect, it } from 'vitest';
import {
  chartListHasMap,
  chartOptionOf,
  chartPlaceholder,
  ensureChinaMap,
  ensureGeoComponent,
  hasChartData,
  normalizeMapData,
  prepareChartOption,
  resetChinaMapState,
  toProvinceShortName,
} from '@/utils/chart';

const mapOption = () => ({
  title: { text: '地区分布' },
  visualMap: { min: 0, max: 10 },
  series: [
    { type: 'map', map: 'china', data: [{ name: '北京市', value: 3 }] },
    { type: 'scatter', coordinateSystem: 'geo', geoIndex: 0, data: [{ name: '朝阳', value: [116.4, 39.9] }] },
  ],
});

describe('图表入口探测', () => {
  it('无数据不显示入口', () => {
    expect(hasChartData([])).toBe(false);
    expect(hasChartData(undefined)).toBe(false);
    expect(hasChartData({})).toBe(false);
    expect(hasChartData([{ series: [] }])).toBe(true);
  });
});

describe('地图 option 归一', () => {
  it('省份全称归一为简称', () => {
    expect(toProvinceShortName('北京市')).toBe('北京');
    expect(toProvinceShortName('内蒙古自治区')).toBe('内蒙古');
    expect(toProvinceShortName('北京')).toBe('北京');
    expect(toProvinceShortName('香港特别行政区')).toBe('香港');
    expect(toProvinceShortName('')).toBe('');
  });

  it('识别地图系列', () => {
    expect(chartListHasMap([mapOption()])).toBe(true);
    expect(chartListHasMap([{ series: [{ type: 'bar' }] }])).toBe(false);
    expect(chartListHasMap('bad')).toBe(false);
  });

  it('地图数据归一后保留散点坐标', () => {
    const option = prepareChartOption(mapOption());
    const series = option.series as Array<Record<string, any>>;
    expect(series[0].data[0].name).toBe('北京');
    expect(series[1].data[0].value).toEqual([116.4, 39.9]);
  });

  it('为散点补齐 geo 组件且不覆盖已有 geo', () => {
    const withGeo = ensureGeoComponent(mapOption());
    expect((withGeo.geo as Record<string, unknown>).map).toBe('china');

    const existing = { ...mapOption(), geo: { map: 'custom' } };
    expect(ensureGeoComponent(existing)).toBe(existing);
  });

  it('兼容包装体与裸 option；非地图 option 原样返回', () => {
    const wrapped = { title: '包装', option: mapOption() };
    const series = chartOptionOf(wrapped).series as unknown[];
    expect(series.length).toBe(2);

    const bar = { series: [{ type: 'bar', data: [1, 2] }] };
    expect(prepareChartOption(bar)).toBe(bar);
  });
});

describe('地图注册健壮性', () => {
  it('缺少 registerMap 时抛错而不是静默吞掉，调用处显示占位', async () => {
    resetChinaMapState();
    await expect(ensureChinaMap(undefined)).rejects.toThrow('registerMap is unavailable');
    const placeholder = chartPlaceholder('地图加载失败');
    expect((placeholder.graphic as Record<string, any>).style.text).toBe('地图加载失败');
  });

  it('注入 registerMap 后注册一次，重复调用不再注册', async () => {
    resetChinaMapState();
    let calls = 0;
    const registered = await ensureChinaMap((name) => {
      calls += 1;
      expect(name).toBe('china');
    });
    expect(registered).toBe(true);
    expect(await ensureChinaMap(() => void 0)).toBe(false);
    expect(calls).toBe(1);
    resetChinaMapState();
  });
});
