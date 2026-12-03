# NewLife.Cube.TDesign 前端

Vue 3 + TDesign 管理后台前端。

## 功能

- 认证：密码/验证码登录、图片验证码、MFA 二步验证、多租户、OAuth、注册、找回密码、账号激活
- 工作台：真实聚合数据、监控曲线、卡片拖动/隐藏/重置
- 账号中心：个人资料、安全设置（改密、绑定手机/邮箱、MFA、第三方绑定、注销）
- 列表页：字段元数据驱动、列设置（显隐/排序，本地持久化）、树形表格、导入导出、开发操作、图表视图
- 导航：Ctrl+K 菜单搜索、多标签页、深浅主题、界面语言
- AI 助手：右下角悬浮球 + SSE 流式对话、工具调用展示、Markdown/Mermaid 渲染、表单智能填充

## 开发

```bash
pnpm install
pnpm dev      # http://localhost:5187
pnpm build    # 输出到 ../wwwroot
```

## 测试

```bash
pnpm test:unit

# E2E（需先构建 UserCenter，webServer 会自动启动，端口 7120）
cd ../../E2ETest
pnpm install
npx playwright install chromium
pnpm test
```
