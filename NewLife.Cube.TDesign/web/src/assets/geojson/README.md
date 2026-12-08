# 离线中国地图边界数据（china.json）

`china.json` 为全国省级边界 GeoJSON，供列表图表中 `series.type=map` 的离线地图渲染使用。
**本皮肤不引用任何在线地图服务**，地图边界完全来自本目录随包发布的静态文件。

## 来源

- 上游仓库：<https://github.com/antvis/china-geojson>
- 数据文件：`src/geojson/china.json`（"China GeoJSON" 数据）
- 许可证：MIT License

上游包元数据（`china-geojson@1.0.0`）：`"licenses": "MIT"`。

## 使用说明

- 文件仅作为静态资源被 `src/utils/chart.ts` 通过 `import('@/assets/geojson/china.json')` 按需加载；
- 省份名称使用简称（如「北京」「内蒙古」），前端在渲染前会做一次全称 → 简称归一（见 `toProvinceShortName`）；
- 更新数据时保持文件名与结构不变，仅替换文件内容即可。

## MIT License 声明

Copyright (c) AntV / china-geojson contributors

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
associated documentation files (the "Software"), to deal in the Software without restriction,
including without limitation the rights to use, copy, modify, merge, publish, distribute,
sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial
portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT
NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES
OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
