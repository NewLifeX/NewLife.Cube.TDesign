# TDesign 皮肤设计说明

> 版本：v2.0 | 日期：2026-12-20
> 设计稿：[TDesign-设计稿.html](TDesign-设计稿.html)（单文件，十屏，可离线双击预览）
> 仓库文档：[功能清单](../../../功能清单.md) · [架构设计](../../../架构设计.md) · [需求文档](../../../需求文档.md)
> 依据（共享仓库，非本仓库相对路径）：《皮肤功能清单 v2.1》60 条编号、《皮肤完成度对比报告》TDesign 现状（60.8%，35 条 ⚠️）、《通知接口》《核心接口架构》《WebAPI 接口规范》。


> **版本更新（2026-12-04）**：仓库已升级 tdesign-vue-next **1.21.0**、tdesign-icons-vue-next **0.4.12**、vue **3.5.47**、vue-router **5.6.1**、pinia **4.1.0**、vite **8.4.1**、vue-tsc **3.3.14**、TypeScript **5.9.3**、echarts **6.1.0**、vitest **5.1.2**；设计稿 CDN 已同步为 TDesign 1.21.0。业务源码零改动，pnpm build 与 104 个单测通过。
>
> **版本更新（2026-12-20）**：v2.0 设计稿优化。新增第十屏“用户导航（UserNav）”：本人账户（资料 / 账号安全 / 我的租户）与系统管理员查看用户（资料详情 / 关联账号 / 令牌 / OAuth 日志 / 操作日志 / 通知记录）两类上下文、手机 390px 横向滚动渐隐，以及加载、目标不存在、无权限、无目标、长用户名、键盘焦点六个状态；账户屏顶部加入真实位置的 UserNav，原页头“个人资料 / 安全设置”分段切换由 UserNav 取代；全站交互补 `:focus-visible` 主色描边。设计稿取消 TDesign/ECharts CDN 外链，改为全内联样式 + 内联 SVG 图表，实现真正单文件离线（控制台 0 错误、无页面级横向溢出，1440 / 390 宽度已检查）。

## 1. 概述与定位

TDesign 皮肤是魔方第三代 SPA 皮肤之一，基于 `@newlifex/cube 0.2.0` + Vue 3.5 + TDesign Vue Next。共享包已覆盖认证状态机、字段映射、列表编排、导入导出、工作台视图、多标签与词表，**皮肤只负责页面布局、TDesign 组件落地与共享包未覆盖的通知 / 权限树 / 文件 / AI 界面**。

本设计稿的目标不是“好看的新稿”，而是**把审计出的 35 条 ⚠️ 逐条收敛成可验收的界面规格**，并明确四个高危缺口的修复路径。

### 1.1 审计口径

《皮肤完成度对比报告》§6.7 给出的 TDesign 现状：

- 实现率 90%，完整率 31.7%（19 ✅ / 35 ⚠️ / 6 ❌），P0 完整率 69.0%，综合 60.8%。
- 强项：D 表单 75%、H 系统特殊页 64%、C-04 列设置、C-09 开发工具、A-06 OAuth 回跳注册、I-01 AI 助手。
- 高危：A-05 MFA 弹窗存在但 `code=-7` 被共享客户端 reject 后不可达；A-01 `-6` 动态验证码同样不可达；A-02 注册页签未按 `register.password` 控制且注册后无激活提示；F 通知域 0；H-02 仅通用角色表单编辑权限串；H-05 仅通用文件实体兜底。

### 1.2 35 条 ⚠️ 收敛清单

| # | 编号 | 现状缺口（审计口径） | 设计稿落点 | 收敛动作 |
|---|------|----------------------|------------|----------|
| 1 | A-01 | `-6` 验证码分支不可达；错误/限流反馈弱 | 屏 1 登录卡 + 错误反馈卡 | 登录结果先判 `code` 再判成功；`-6` 展开验证码行并展示 `captchaId`；429 倒计时 |
| 2 | A-02 | 注册页签未按 `register.password` 控制；无激活提示 | 屏 1 注册卡 | 页签按 `register.password/sms/mail` 渲染；成功后展示“请激活邮箱 + 重发” |
| 3 | A-03 | 找回密码缺渠道识别与两步态 | 屏 1 找回卡 | 按账号格式选 SMS/Mail 通道；三步步骤条；重置后回登录 |
| 4 | A-07 | SSO / OIDC 入口与回跳未成体系 | 屏 1 登录卡第三方区 | 与 OAuth 并列；回跳未绑定进入 A-06 注册卡 |
| 5 | B-02 | 无面包屑；icon / newWindow / visible 未处理 | 屏 2 壳层与导航 | 面包屑由菜单链路生成；`visible=false` 只做标签标题；`newWindow` 新窗口 |
| 6 | B-03 | 用户信息区不完整 | 屏 2 用户下拉 | 头像/昵称/角色/工作台/个人资料/安全设置/切换租户/退出 |
| 7 | B-04 | 租户切换只做了字段，没有切换器 | 屏 2 顶栏租户 + 屏末卡 | 当前租户、可切换列表、租户 0 后台入口、切换后刷新 |
| 8 | B-05 | 多标签缺右键/关闭其它/恢复 | 屏 2 标签条 | 首页固定不可关；更多菜单；localStorage 恢复；退出清空 |
| 9 | B-06 | 菜单搜索只按名称 | 屏 2 侧栏搜索 + 屏末卡 | 名称 / 拼音全拼 / 首字母三路；命中展开分组；`~` 根菜单不参与 |
| 10 | B-07 | 仅有深色开关，无布局/密度/语言闭环 | 屏 2 顶栏 + 屏末卡 | 主题三态、布局三态、密度两态、11 语切换与持久化 |
| 11 | B-08 | 错误页与加载页未成体系 | 屏 9 状态页 | 401/403/404/429/500 + 首次加载骨架 |
| 12 | B-10 | 手机深度适配不足 | 全部屏 + 屏 2 抽屉 | ≤992px 抽屉侧栏、单列、表格横滚；≤700px 收顶栏次要入口 |
| 13 | C-02 | 搜索缺多选 / 数值区间 / 地区 / LOV / 折叠 | 屏 3 查询区 | 全类型查询控件 + 更多筛选 + 重置/查询 |
| 14 | C-03 | 表格缺行底色 / 彩色文字 / 虚拟列 / 图片等 | 屏 3 表格 + ItemType 样张 | 覆盖链接、Map、树、布尔、枚举、金额、百分比、时长、IP、图片、省略、颜色、图标、文件、Json、Markdown、地区、LOV |
| 15 | C-06 | 导出只有单一入口，无格式说明 | 屏 3 导出与高级菜单卡 | Excel/Csv/Json/Xml/Zip + 表头差异 + 文件流失败提示 |
| 16 | C-07 | 导入无结果明细 | 屏 3 导入结果卡 | 一个入口自动识别四种格式；成功/失败行与处理建议 |
| 17 | C-08 | 批量删除 / 删除全部缺二次确认与反馈 | 屏 3 批量条 + 删除卡 | 条件摘要 + 确认词 + 禁用态；部分失败逐条汇报 |
| 18 | C-09 | 开发操作仅入口 | 屏 3 高级菜单卡 | 备份 / 备份导出 / 恢复 / 清空表；仅开发模式 + 系统管理员 |
| 19 | C-10 | 操作列与批量条不成体系 | 屏 3 | 行操作 + 批量启用/停用/删除 + 取消选择 + 反馈 toast |
| 20 | C-11 | 统计行缺 ItemType 格式化 | 屏 3 表格统计行 | 金额/百分比/时长按类型格式化，主键列“总计” |
| 21 | C-13 | 自定义 toolbar / 渲染器 / preset 未覆盖 | 屏 3 ItemType 样张 | 用虚拟列、超链接、渲染器示例表达扩展点 |
| 22 | D-03 | 表单 ItemType 不全 | 屏 4 扩展信息 | LOV、地区、时长、文件、图片、富文本、Markdown、Json、颜色、图标、Map |
| 23 | D-04 | 校验 / fieldErrors / 未保存确认不足 | 屏 4 顶部告警 + 字段错误 + 未保存弹窗 | `-2` 逐字段错误；必填/说明；保存 toast；离开确认 |
| 24 | D-05 | 附件上传/预览/下载不完整 | 屏 4 附件区 | 图片缩略、文件列表、预览/下载/删除、类型与大小限制 |
| 25 | G-01 | 个人中心字段不全 | 屏 7 资料卡 | 头像、显示名、角色、在线、登录次数、上次登录/IP、注册时间 |
| 26 | G-02 | 改密与绑定不完整 | 屏 7 安全设置 | 改密强度、邮箱/手机换绑、第三方绑定/解绑、保留登录方式约束 |
| 27 | H-02 | 仅通用角色表单编辑权限串 | 屏 8 角色权限树 | 菜单树 + 6 权限位矩阵 + 父级半选 + 保存掩码 |
| 28 | H-03 | 用户角色分配只有通用表单 | 屏 8 角色分配卡 | 主角色 + 角色组 + 数据范围说明 |
| 29 | H-04 | 仅通用 configMode，无设置中心 | 屏 8 设置中心卡 | 5 个单对象配置 + 4 个列表型配置聚合 |
| 30 | H-05 | 仅通用文件实体/上传兜底 | 屏 8 文件管理 | 路径、上传、下载、删除、压缩、解压、复制、移动、重命名、存储分布 |
| 31 | H-06 | 特殊页零散 | 屏 8 入口网格 | 数据库 / 模型 / 值集 / 作业 / 部件 / 通知发送 |
| 32 | J-01 | 文案静态中文，`html lang` 固定，无 RTL | 全部屏 + 屏 2 语言 | 文案走词表；实体/字段/枚举由后端下发；`html lang/dir` 同步 |
| 33 | J-02 | 加载/空/错误/反馈/确认不齐 | 屏 3 三态 + 全屏 | 骨架、空态、错误重试、危险确认、按钮权限显隐 |
| 34 | J-03 | 401/403/429 与 SSE ticket 未统一 | 屏 9 + 屏 6 | 401 回跳、403 落页、429 倒计时；SSE 只用一次性 ticket |
| 35 | J-04 | XSS 清理与上传限制提示缺失 | 屏 4 富文本/Markdown/Json + 屏 8 上传 | 白名单清理、Markdown/Mermaid 渲染前清理、类型/大小提示 |

### 1.3 6 条 ❌ 的补齐

| 编号 | 现状 | 本设计稿 |
|------|------|----------|
| A-05 | MFA 弹窗存在但不可达 | 屏 1 独立“二步验证”区块：`code=-7` → 取 `data.mfaToken` → `/Mfa/Verify`，含备用码与取消 |
| E-03 | 无 AI 诊断 | 屏 5 AI 诊断卡：管理员触发，SSE 日志与下载报告 |
| F-01 | 通知域 0 | 屏 6 铃铛：未读数、最近消息、查看全部、99+ 规则 |
| F-02 | 通知域 0 | 屏 6 消息中心 + 偏好矩阵 + 详情处理 |
| F-03 | 通知域 0 | 屏 6 SSE 状态卡：ticket、重连、轮询兜底 |
| F-04 | 通知域 0 | 屏 6 移动端设备登记/注销 |

> 说明：F-03 / F-04 为 P2，但“通知域 0”是审计里最刺眼的一项，本稿一次画全，避免后续再返工补屏。

## 2. 技术栈与版本

| 项 | 仓库现状 / 设计稿 | 说明 |
|----|-------------------|------|
| Vue | 3.5.x（仓库 `web/package.json`） | 组合式 API + `<script setup>` |
| TDesign Vue Next | **1.21.0**（仓库锁定） | v2.0 起设计稿不再引用 CDN，组件外观由内联 CSS 复刻，与仓库版本解耦 |
| TDesign 最新版 | **1.21.0**（`npm view` 实测） | 升级需单独评估；设计稿只用两版共有的类名与结构 |
| 图标 | `tdesign-icons-vue-next` | 设计稿顶栏/侧栏用内联 SVG 复刻同名图标语义 |
| 状态管理 | Pinia | `stores/app.ts`（主题/折叠/站点）、`stores/user.ts`（用户/菜单/权限） |
| 图表 | 仓库 ECharts **6.1.0**（package.json） | 设计稿 v2.0 不加载外部脚本：无 `window.echarts` 时用内联 SVG 画同一份 option 数据，随主题重绘；落地仍用仓库 ECharts |
| 共享包 | `@newlifex/cube 0.2.0` | `PageLogic`/`AuthLogic`/`createCubeApi`/`createTab` 等 |
| 构建 | Vite 6 + TypeScript | 设计稿为静态 HTML，不参与构建 |

**版本风险**：TDesign 1.12 → 1.21 跨 9 个小版本，`Table` 列控制器、`Dialog` 的 `on-before-ok`、`Select` 的 `valueDisplay` 等存在行为差异；升级前先跑仓库 12 个 Vitest 文件与 14 个 Playwright spec。设计稿刻意只用稳定结构（`t-layout/t-menu/t-table/t-form/t-dialog/t-drawer/t-card/t-empty`），不依赖 1.21 新增 API。

## 3. 设计令牌

设计稿在 `:root` 定义令牌并逐项注释；同时写入 TDesign 语义变量（`--td-*`）供组件读取。暗色由 `html[data-theme=dark]` 与 `html[theme-mode=dark]` **双选择器**生效（仓库 `utils/theme.ts` 使用后者）。v2.0 起所有组件样式内联，不加载外部 CDN。

| 类别 | 令牌 | 取值 | 用途 |
|------|------|------|------|
| 字体 | `--font-sans` | `"PingFang SC","Microsoft YaHei",system-ui,…` | 全站正文 |
| 字体 | `--font-mono` | `ui-monospace, Consolas, …` | IP、Token、Json、TraceId |
| 字号 | `--fs-page-title` | 20px | 页面标题 |
| 字号 | `--fs-card-title` | 16px | 卡片标题 |
| 字号 | `--fs-body` | 14px | 正文与表格（TDesign 默认） |
| 字号 | `--fs-caption` | 12px | 辅助说明、表头、标签 |
| 间距 | `--sp-1…6` | 4 / 8 / 12 / 16 / 24 / 32 | 栅格与内边距 |
| 圆角 | `--radius-sm` | 3px | 按钮、输入、标签（TDesign `radius-default`） |
| 圆角 | `--radius` | 6px | 卡片、弹窗、抽屉（`radius-medium`） |
| 圆角 | `--radius-pill` | 999px | 规格标签、角标 |
| 主色 | `--brand` | `#0052D9` | TDesign `brand-color-7` |
| 主色 | `--brand-hover/active` | `#366EF4` / `#003CAB` | 悬停 / 按下 |
| 主色 | `--brand-light/focus` | `#F2F3FF` / `#D9E1FF` | 浅底 / 聚焦环 |
| 语义 | `--success` | `#2BA471` | 成功、在线、正常 |
| 语义 | `--warning` | `#E37318` | 待激活、告警 |
| 语义 | `--danger` | `#D54941` | 删除、锁定、错误 |
| 中性 | `--bg-page` / `--bg-container` | `#F3F3F3` / `#FFFFFF` | 页面底 / 卡片 |
| 中性 | `--bg-sub` / `--bg-hover` | `#F3F3F3` / `#F5F5F5` | 表头、次级容器 / 悬停 |
| 中性 | `--border` / `--border-light` | `#DCDCDC` / `#E7E7E7` | 控件 / 分隔线 |
| 文字 | `--text-1/2/3` | 90% / 60% / 40% 黑 | 主文 / 次文 / 弱文 |
| 控件 | `--ctrl-s/m/l` | 24 / 32 / 40px | small / medium / large |
| 阴影 | `--shadow-pop` | `0 6px 24px rgba(0,0,0,.12)` | 弹层/抽屉；卡片只用 1px 边框 |
| 暗色 | 上述变量整体覆盖 | 页面 `#181818`、容器 `#242424`、边框 `#3D3D3D`、品牌 `#4582FF` | 对比度优先 |

**只允许 3 / 6 两档圆角**，卡片阴影为 `none`，靠 1px 边框分层；这是本皮肤与“堆默认组件”的主要区别（J-05）。

## 4. 十屏说明

| 屏 | 锚点 | 覆盖编号 | 关键内容 |
|----|------|----------|----------|
| 登录与账号 | `#screen-login` | A-01…A-08、J-01 | 密码/短信/邮箱页签、`-6` 动态验证码、`-7` 二步验证、注册（按 `register.*`）、激活提示、找回、OAuth、SSO、错误/429/锁定、能力开关矩阵 |
| 壳层与导航 | `#screen-shell` | B-01…B-09、J-02 | 56px 顶栏 + 232px 浅色侧栏（折叠 64 / 抽屉）、菜单搜索（拼音/首字母）、多标签、面包屑、主题/布局/密度/语言、租户切换、通知角标、用户菜单、AI 悬浮球 |
| 列表页 | `#screen-list` | C-01…C-12、J-02、J-04 | 全类型查询区、工具栏权限徽标、批量条、14 列表格、统计行、分页、图表切换（ECharts）、ItemType 样张、导入结果、删除全部确认、导出/高级菜单卡、加载/空/错误三态、列设置抽屉、批量反馈 |
| 表单与详情 | `#screen-form` | D-01…D-06、J-02、J-04 | 分组两列栅格、全 ItemType、`-2` fieldErrors、只读系统信息、附件、富文本/Markdown/Json、固定操作条、已保存 toast、未保存确认、详情描述、审计轨迹、单对象配置页 |
| 工作台 | `#screen-workbench` | E-01…E-03、I-01 | KPI、监控曲线、快捷入口、个人/系统信息、布局编辑（拖动/隐藏/保存/重置）、AI 诊断 SSE、AI 助手对话 + 工具卡 + Mermaid + 表单桥接 |
| 通知 | `#screen-notify` | F-01…F-04、J-02、J-03 | 铃铛下拉、SSE 状态、消息中心（分类/筛选/处理/删除）、通知偏好矩阵、详情处理、移动端设备、管理端发送入口 |
| 个人中心与安全 | `#screen-account` | G-01…G-03、J-02 | 资料卡、资料编辑（主键只读）、改密与强度、邮箱/手机换绑、第三方绑定、MFA 开启/关闭、注销账号双重确认；页头顶部新增 UserNav（v2.0） |
| 用户导航（v2.0） | `#screen-usernav` | G-04、H-08、J-02、J-05 | 本人账户 / 管理员查看用户两类上下文、手机 390 横向溢出渐隐、加载 / 目标不存在 / 无权限 / 无目标 / 长用户名 / 键盘焦点六态、规格与验收 |
| 系统管理 | `#screen-admin` | H-01…H-07、J-02 | 角色权限树（6 权限位/半选/保存）、用户角色分配、设置中心 5+4、文件管理全套、无 `/meta` 降级页、H-06 入口网格 |
| 状态页 | `#screen-status` | B-08、J-02、J-03 | 401/403/404/429/500、首次加载骨架、错误分流表、危险确认约定 |

### 4.1 重点修复的界面语义

1. **MFA 可达（A-05）**：共享包对 `code=-7` 会 `Promise.reject`，所以登录结果处理必须在 **catch/响应分流** 里读取 `code` 或 `message` 的 `mfa_required:{token}`，再打开二步验证；不能只在成功回调里处理。设计稿把 MFA 画成登录卡的下一步，而不是独立页，保证 `mfaToken` 不丢。
2. **动态验证码（A-01）**：`-6` 时展示“需要图形验证码（第 N 次尝试）”，图形与 `captchaId` 一起刷新；不再只在 `login.captcha=true` 时静态展示。
3. **注册页签（A-02）**：`register.password/sms/mail` 分别控制三个页签；`requireMailVerify` 决定注册成功后是否强制激活提示。
4. **通知域（F）**：铃铛、列表、详情、偏好、SSE、设备六件事全部按《通知接口》端点绘制；SSE 只传 ticket，令牌不进 URL。
5. **权限树（H-02）**：用菜单树 × 6 权限位矩阵替代权限串输入；父级半选、列级全选、保存掩码。
6. **文件管理（H-05）**：路径导航 + 文件表 + 全套操作 + 上传区 + 存储分布，不再用通用文件实体兜底。
7. **无 meta 降级（H-07）**：接口型控制器显示“页面暂不支持（缺少元数据）”+ 现有端点 + 返回/ Swagger / 复制地址，不白屏。
8. **删除全部 / 批量反馈（C-08/C-10）**：条件摘要 + 输入确认词 + 按钮禁用；批量结果区分全成功、部分失败、权限失败。

### 4.2 用户导航（UserNav，v2.0 新增，屏 10）

**两类上下文，共用一个组件。** 入口位置固定：多标签栏下方、页头与主内容上方，作为页面内容的第一块（与多标签栏 12px，与页头 12px）；顶栏用户下拉仍是全局入口。普通列表、工作台等无关页面不显示。

| 上下文 | 何时出现 | 导航项（本皮肤实际路径） | 目标编号 |
| --- | --- | --- | --- |
| 本人账户 `account` | 路由为 `/account/profile`、`/account/security`、`/account/tenants` | 资料 `/account/profile`；账号安全 `/account/security`；我的租户 `/account/tenants`（仅 `enableTenant === true`；已在租户页时保持可见，避免开关短暂为 false 时导航项消失） | 不需要编号；不发目标摘要请求 |
| 管理员查看用户 `user` | `isSystemAdmin === true` 且路径为 `/Admin/User/Detail`（兼容 `/Detail/:id`）、`/Admin/User/Edit`、`/Admin/UserConnect`、`/Admin/UserToken`、`/Admin/OAuthLog`、`/Admin/Log`、`/Admin/NotificationRecord`，并能解析出正整数目标 | 资料详情、关联账号、令牌、OAuth 日志、操作日志、通知记录 | 路由参数 `id` → `userId` → `Id` / `id`（仅 Detail / Edit）；关联列表上普通记录的 id 不当作目标 |

**链接与激活**（保持本皮肤 vue-router 的既有路径格式，全部用 `RouterLink` 站内跳转，不整页刷新）：

- 资料详情：`/Admin/User/Detail?Id={id}`（如将来已有 `/Detail/:id` 用户详情页，保留该地址兼容）；`/Admin/User/Edit` 也激活“资料详情”。
- 关联账号：`/Admin/UserConnect?userId={id}`；令牌：`/Admin/UserToken?userId={id}`；OAuth 日志：`/Admin/OAuthLog?userId={id}`；操作日志：`/Admin/Log?userId={id}`；通知记录：`/Admin/NotificationRecord?userId={id}&channel=InApp`。
- 激活项按路径判定；**Edit 激活资料**；仅带与目标相关的查询参数（`userId` / `Id` / 固定的 `channel=InApp`），不照搬当前页面的筛选与分页。

**权限边界**：

- 仅 `isSystemAdmin === true` 才展示他人用户上下文；缺该字段按无权限。非系统管理员即使在 URL 里手工加 `?userId=`，也不显示导航、不解析他人目标、不发目标摘要请求、不生成指向他人的链接。
- 只有能解析出正整数目标时才显示管理员上下文；0、负数、小数、十六进制、带其他字符、数组中的非首项都不算。无目标（例如 `/Admin/UserConnect` 直接打开）不显示。
- 为显示目标姓名而发起的摘要请求是可选增强：失败或无权时回退“用户 #id”，不阻塞导航、不显示邮箱等敏感字段、不写 localStorage。

**尺寸与布局**：本人账户条高 44px（`--brand-light` 图标 32×32）；管理员条高 50px（返回 32×32 + 头像 36×36 + 编号胶囊 22px）；导航项最小高 40px（满足触控）、桌面单行，`gap: 2px`、水平内边距 11px；上下文右侧 12px + 1px `--border-light` 分隔线，条内 gap 10px。≤760px 时管理员上下文独占第一行、导航项换第二行并横向滚动；本人账户隐藏“账号中心”标签只留三项。RTL 使用逻辑方向。

**状态**：加载时先显示“用户 #id”，条高固定 50px，摘要返回只替换文字；目标不存在 / 摘要无权读取都回退“用户 #id”（可带“资料不可用”），不显示敏感字段；非管理员或无目标时**整条不渲染**；长用户名单行省略（姓名 max-width 220px，窄屏受 flex 约束），`title` 保留全文，编号和激活项不被挤掉。

**横向溢出**：导航项 `flex: none` + `white-space: nowrap`，滚动容器 `overflow-x: auto`、隐藏滚动条、`scroll-snap-type: x proximity`；右侧 28px 由透明到 `--bg-container` 的渐隐提示，滚到尽头消失；页面本身不产生横向滚动。

**可访问性与主题令牌**：`nav aria-label`、列表 `role="list"` / 项 `role="listitem"`、当前项 `aria-current="page"`、图标 `aria-hidden`、返回按钮独立 `aria-label`；Tab 顺序与视觉一致、Enter 打开、`:focus-visible` 2px 主色描边（offset 1px）；触控目标 ≥40px。颜色只用 `--text-1/2/3`、`--bg-container`、`--bg-hover`、`--border-light`、`--brand`、`--brand-light`、`--radius`、`--radius-sm`、`--radius-pill`，暗色由 `html[data-theme=dark]` 自动覆盖，不写死颜色。

**保留 / 改进 / 新增（v2.0）**

| 类别 | 内容 |
| --- | --- |
| 保留 | 原九屏的资料卡、资料编辑（主键只读）、改密 / 绑定 / MFA / 注销安全区、`--brand #0052D9` 与 3 / 6 两档圆角的 TDesign 视觉语言；所有原有功能编号 |
| 改进 | 账户屏页头去掉重复的“个人资料 / 安全设置”分段切换，统一由 UserNav 承担；全站交互补 `:focus-visible` 主色描边（原依赖浏览器默认）；入口收敛为 44px 单行条，明确当前项与 40px 触控高度；导航条只用令牌，暗色自动跟随；设计稿移除 CDN，离线可打开、图表以内联 SVG 还原 |
| 新增 | 屏 10（两类上下文 + 手机溢出 + 6 个状态）；账户屏顶部真实位置的 UserNav；目标编号解析与权限边界规格、摘要失败回落、长文本省略、渐隐滚动提示、`aria-current` / `role` 约定 |

**验收点（G-04 / H-08）**

- [ ] 本人从资料切到账号安全、再切到我的租户，激活态正确且页面可用；`enableTenant=false` 时租户项隐藏，租户页本身仍保留该项。
- [ ] 系统管理员从用户详情进入上下文，资料详情 / 关联账号 / 令牌 / OAuth 日志 / 操作日志 / 通知记录六项可依次切换，目标 id 全程保持（`userId` / `Id` 与 `channel=InApp` 正确），刷新后仍可用，Edit 激活资料。
- [ ] 非管理员（或缺少 `isSystemAdmin`）手工带 `?userId=` 不显示 UserNav、不请求他人摘要；无目标 / 非用户路径不显示。
- [ ] 手机宽度（390）导航项可横向滚动且页面级无横向溢出；右侧渐隐提示存在；Tab 可聚焦，`:focus-visible` 可见，Enter 可跳转。
- [ ] 加载、目标不存在、无权限、长用户名四态符合上文；不出现敏感字段或 localStorage 残留。
- [ ] 回归：普通无关页面（列表 / 工作台 / 通知等）不显示 UserNav；暗色主题下颜色全部来自令牌。

## 5. 落地映射（web/src 真实文件）

| 设计区块 | 现有文件 | 落地方式 |
|----------|----------|----------|
| 壳层、顶栏、侧栏、标签 | [layouts/default.vue](../../../../NewLife.Cube.TDesign/web/src/layouts/default.vue) | 已是 56px 顶栏 + 232/64 侧栏 + `t-tag` 标签条；补面包屑已有、补 `newWindow` 与右键菜单 |
| 菜单渲染 | [components/MenuTree.vue](../../../../NewLife.Cube.TDesign/web/src/components/MenuTree.vue)、[utils/menu.ts](../../../../NewLife.Cube.TDesign/web/src/utils/menu.ts) | 递归 `t-submenu`；补充 `visible` / `newWindow` |
| 菜单搜索 | [components/MenuSearch.vue](../../../../NewLife.Cube.TDesign/web/src/components/MenuSearch.vue) | 全局搜索弹窗；与侧栏过滤共用 `filterMenus` |
| 主题 / 折叠 / 站点 | [stores/app.ts](../../../../NewLife.Cube.TDesign/web/src/stores/app.ts)、[utils/theme.ts](../../../../NewLife.Cube.TDesign/web/src/utils/theme.ts) | `theme-mode=dark` 已实现；补布局/密度令牌 |
| 语言 / 租户 | [components/LanguageSwitch.vue](../../../../NewLife.Cube.TDesign/web/src/components/LanguageSwitch.vue)、[utils/language.ts](../../../../NewLife.Cube.TDesign/web/src/utils/language.ts)、[utils/tenant.ts](../../../../NewLife.Cube.TDesign/web/src/utils/tenant.ts) | `Accept-Language` 与 `X-Tenant` 已接；租户切换在 `default.vue` 用户菜单里 |
| 登录 / 注册 / 找回 / 激活 | [views/login/index.vue](../../../../NewLife.Cube.TDesign/web/src/views/login/index.vue)、[views/login/register.vue](../../../../NewLife.Cube.TDesign/web/src/views/login/register.vue)、[views/login/forgot-password.vue](../../../../NewLife.Cube.TDesign/web/src/views/login/forgot-password.vue)、[views/activate/index.vue](../../../../NewLife.Cube.TDesign/web/src/views/activate/index.vue) | MFA 弹窗与 `/Mfa/Verify` 已有，**需把 -7 分支从成功回调移到错误分流**；注册页签改为按 `LoginConfig.register` 渲染 |
| 列表 / 动态页 | [views/dynamic/DynamicPage.vue](../../../../NewLife.Cube.TDesign/web/src/views/dynamic/DynamicPage.vue)、[components/SearchBar.vue](../../../../NewLife.Cube.TDesign/web/src/components/SearchBar.vue) | `/meta` 驱动；补图表分段、统计行格式、删除全部条件摘要 |
| 列设置 | [components/ColumnSetting.vue](../../../../NewLife.Cube.TDesign/web/src/components/ColumnSetting.vue)、[utils/prefs.ts](../../../../NewLife.Cube.TDesign/web/src/utils/prefs.ts) | 抽屉已有；补固定列与恢复默认 |
| 表单控件 | [components/FieldInput.vue](../../../../NewLife.Cube.TDesign/web/src/components/FieldInput.vue)、[utils/form.ts](../../../../NewLife.Cube.TDesign/web/src/utils/form.ts) | `resolveControl` 已覆盖；补上传预览、Markdown/Json 全宽 |
| 工作台 | [views/home/index.vue](../../../../NewLife.Cube.TDesign/web/src/views/home/index.vue) | KPI/监控/布局编辑已有；补 AI 诊断卡 |
| AI 助手 | [components/AiAssistant.vue](../../../../NewLife.Cube.TDesign/web/src/components/AiAssistant.vue)、[utils/aiChat.ts](../../../../NewLife.Cube.TDesign/web/src/utils/aiChat.ts)、[utils/aiFormBridge.ts](../../../../NewLife.Cube.TDesign/web/src/utils/aiFormBridge.ts)、[utils/mermaidRenderer.ts](../../../../NewLife.Cube.TDesign/web/src/utils/mermaidRenderer.ts) | 已实现 SSE、工具卡、填充表单、Mermaid；设计稿对齐其气泡与工具卡样式 |
| 个人资料 / 安全 | [views/account/profile.vue](../../../../NewLife.Cube.TDesign/web/src/views/account/profile.vue)、[views/account/security.vue](../../../../NewLife.Cube.TDesign/web/src/views/account/security.vue)、[views/account/tenants.vue](../../../../NewLife.Cube.TDesign/web/src/views/account/tenants.vue) | 改密、绑定、MFA、注销已有；补资料字段与主键校验展示；页头插入 UserNav（v2.0） |
| 用户导航（v2.0） | 新增 `web/src/components/UserNav.vue`、`web/src/utils/userNav.ts`；接入 `views/account/*` 与 `views/dynamic/DynamicPage.vue` | 本人账户 + 系统管理员查看用户两类上下文，路径级激活与权限边界见 §4.2；目标摘要失败回落“用户 #id” |
| 错误页 | [views/error/403.vue](../../../../NewLife.Cube.TDesign/web/src/views/error/403.vue)、[views/error/404.vue](../../../../NewLife.Cube.TDesign/web/src/views/error/404.vue) | 补 429/500 与首次加载骨架（可复用 `t-empty`） |
| API 客户端 | [api/index.ts](../../../../NewLife.Cube.TDesign/web/src/api/index.ts) | `createCubeApi` + 语言/租户头；`-6/-7` 需在调用侧分流 |
| 路由 | [router/index.ts](../../../../NewLife.Cube.TDesign/web/src/router/index.ts) | 补 `/notify`、`/admin/role`、`/admin/file`、`/admin/**` 特殊页 |
| **新增** 通知中心 | `web/src/views/notify/index.vue`（待建） | 铃铛 + 列表 + 详情 + 偏好 + 设备，全部按 `/Notify/*` |
| **新增** 角色权限树 | `web/src/views/admin/role-permission.vue`（待建） | `/api/Admin/Role/PermissionTree` + `SavePermission` |
| **新增** 文件管理 | `web/src/views/admin/file-manager.vue`（待建） | `/api/Admin/File/*` |
| **新增** 无 meta 降级 | `web/src/views/error/no-meta.vue`（待建） | 由 `DynamicPage` 在 `/meta` 404 时渲染 |

> 设计稿里的接口均为现有端点，未新增接口。新增文件只是前端页面文件，不改变后端契约。

## 6. 迁移与风险

### 6.1 已记录的设计取舍

1. **TDesign 没有 Result 组件**：实测 1.12 与 1.21 的 CSS/ES 包都不含 `t-result`。状态页改用 `t-empty` + `.status-code/.status-title/.status-desc` 状态块，视觉与 Result 等价，避免发明类名。设计稿注释已标明。
2. **设计稿工具条不属于产品 UI**：10 屏切换、明暗、宽度采用深色中性条，避免与皮肤令牌混淆；产品内不出现该条。
3. **2K 内容上限放宽**：`body[data-width=2k]` 下列表 1840、工作台 2080、系统管理 1840，避免 2560 舞台只占中间一条；1440 维持 1280 / 1440。
4. **手机端浮层收起**：≤700px 隐藏顶栏次要按钮（搜索/刷新/主题/语言）与工具条下拉，真实实现用底部抽屉或 `t-drawer` 承载；设计稿保留按钮与角标，不画被遮挡的浮层。
5. **通知铃铛下拉预留空间**：屏 6 的铃铛卡为展开的下拉预留 262px 纵向空间，避免像常见设计稿那样下拉盖住说明文字。
6. **离线图表**：v2.0 移除 ECharts CDN；设计稿无 `window.echarts` 时用内联 SVG 按同一份 option 数据作图（柱/折线/双轴与图例），并随主题切换重建；仓库图表仍用 ECharts 6.1.0，不据此改依赖。
7. **“深度”多语言**：AI 助手的 Markdown / Mermaid 渲染前必须走 `aiMarkdown` 的清理逻辑（J-04），设计稿只做静态示意。

### 6.2 迁移步骤（建议顺序）

1. **P0 修复**：`-7/-6` 分流（登录页）→ `register.*` 页签 → 激活提示 → 删除全部/批量反馈 → 状态页。
2. **通知域**：新建 `/notify` 路由与页面，先做铃铛 + 列表 + 已读，再接 SSE ticket 与轮询兜底。
3. **系统管理**：权限树（H-02）→ 角色分配（H-03）→ 文件管理（H-05）→ 无 meta 降级（H-07）。
4. **表单/列表细节**：ItemType 样张逐项对齐、附件预览、图表释放、统计行格式。
5. **主题收口**：布局/密度令牌、2K 栅格、手机抽屉回归。

### 6.3 风险

| 风险 | 影响 | 对策 |
|------|------|------|
| 共享包对 `-7/-6` reject | 登录卡住、MFA 永远打不开 | 在 `catch` 里按 `ApiError.code` 与 `message` 分流；补单测 |
| TDesign 1.12 → 1.21 升级 | 表格/弹窗行为变化 | 升级独立提交，先跑 Vitest + Playwright |
| SSE 在反向代理后被缓冲 | 通知不实时 | 轮询兜底 + `X-Accel-Buffering: no` 类部署配置（后端） |
| 权限树保存为掩码 | 与后端 `PermissionFlags` 不一致会写错权限 | 以前端常量映射 6 位，保存前校验 |
| 文件管理路径穿越 | 安全风险 | 后端 `File/*` 已限制根目录；前端只提交相对路径 |
| 手机端表格过宽 | 操作不可达 | 表格横滚 + 操作列固定；≤700px 收敛为“更多” |

## 7. 验收清单

### 7.1 设计稿自检（已执行）

| 项 | 结果 |
|----|------|
| `<section` / `</section>` | 10 / 10（v2.0 新增 `screen-usernav`） |
| 10 个屏 id | `screen-login/shell/list/form/workbench/notify/account/usernav/admin/status` 全部存在 |
| `.spec-bar` | 10 |
| 重复 id | 0（79 个 id 唯一） |
| `lorem` / `TODO` | 0 / 0 |
| 非法/缺失 hash 链接 | 0（所有 `#` 链接目标均存在） |
| HTML 标签闭合 | 0 错误（html.parser 栈校验） |
| 1440 / 390 溢出 | 10 屏均 0 溢出（`documentElement.scrollWidth == innerWidth`，离线 file://） |
| 控制台错误 / 页面异常 / 资源失败 | 0 / 0 / 0（Chromium headless，全部网络请求已拦截） |
| 切屏 hash 恢复 | 刷新 `#screen-notify` 后仍停留在通知屏 |
| 主题切换 | `data-theme=dark` + `theme-mode=dark` 同时生效，内联 SVG 图表按新令牌重绘 |
| 宽度示意 | 390 自动进入抽屉态，侧栏隐藏，顶栏仅保留 2 个图标 |
| 侧栏折叠 | 232px → 64px |
| 图表 | 无 ECharts 时 `#chart-list` 内联 SVG 1246×300（9 柱 + 1 折线）；`#chart-monitor` 内联 SVG 869×200（2 折线） |
| 列设置 | 点击“列设置”滚动到抽屉演示 |
| 暗色对比 | 页面 `#181818`、文字 90% 白；表格/菜单/弹层可读 |

### 7.2 实现验收（落地时逐项勾）

- [ ] 登录：`-6` 出现验证码、`-7` 进入二步验证、429 倒计时、锁定解锁入口。
- [ ] 注册：`register.password/sms/mail` 三个页签按开关渲染；`requireMailVerify` 后展示激活提示与重发。
- [ ] 通知：铃铛未读、消息中心筛选、已读/全部已读/处理/删除、偏好保存、SSE 断线轮询、设备登记/注销。
- [ ] 权限树：菜单树渲染、6 权限位、父级半选、保存后回读一致。
- [ ] 文件管理：上传/下载/删除/压缩/解压/复制/移动/重命名全部可用，越权路径被拒绝。
- [ ] 无 meta：`/meta` 404 时显示说明页，不白屏、不 404。
- [ ] 删除全部：无查询条件时禁用；有条件下二次确认 + 确认词；失败逐条反馈。
- [ ] 列表：全 ItemType 渲染、列设置持久化、图表切换释放实例、统计行格式正确。
- [ ] 表单：`-2` 字段错误、必填、只读、附件、未保存确认、保存反馈。
- [ ] 壳层：面包屑、菜单搜索三路命中、多标签恢复、租户切换刷新、主题/语言/布局持久化。
- [ ] 响应式：1440/2560 不畸形；≤992 抽屉 + 单列；≤700 表格横滚、顶栏收敛。
- [ ] 无障碍：图标按钮 `aria-label`、`focus-visible`、危险操作二次确认。
- [ ] G-04 / H-08（v2.0）：UserNav 两类上下文、六类管理员项、权限边界、手机横滚与六种状态按 §4.2 验收。

### 7.3 交付物

- [TDesign-设计稿.html](TDesign-设计稿.html)：十屏可交互设计稿（约 4,887 行 / 约 424 KB，单文件离线，无外部请求）。
- 本文：实现映射、令牌、收敛清单与验收标准。

（完）
