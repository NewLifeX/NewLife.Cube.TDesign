import { describe, expect, it } from 'vitest';
import {
  buildMenuSearchEntries,
  filterMenus,
  filterQuickMenus,
  findMenuByExactUrl,
  findMenuByUrl,
  findMenuChain,
  findMenuForPageHeader,
  flattenMenus,
  isMenuSearchable,
  isQuickHiddenMenu,
  leafMenus,
  menuRemarkOf,
  menuTitleOf,
  mixSideMenus,
  normalizeRouteUrl,
  resolveMenuIcon,
  searchMenuEntries,
  topMenus,
  type MenuNode,
} from '@/utils/menu';

/** 按完整 MenuItem 结构构造菜单节点，避免测试数据缺字段或使用类型断言 */
const menuNode = (
  patch: Pick<MenuNode, 'id' | 'name' | 'displayName' | 'parentId' | 'url'> & Partial<MenuNode>,
): MenuNode => ({
  id: patch.id,
  name: patch.name,
  displayName: patch.displayName,
  parentId: patch.parentId,
  url: patch.url,
  icon: patch.icon,
  visible: patch.visible ?? true,
  newWindow: patch.newWindow,
  permissions: patch.permissions,
  pinYin: patch.pinYin,
  initials: patch.initials,
  children: patch.children ?? [],
  remark: patch.remark,
  searchable: patch.searchable,
});

const menus: MenuNode[] = [
  menuNode({
    id: 1,
    name: 'School',
    displayName: '教务系统',
    parentId: 0,
    url: '/School',
    children: [
      menuNode({ id: 2, name: 'Class', displayName: '班级', parentId: 1, url: '/School/Class' }),
      menuNode({ id: 3, name: 'Student', displayName: '学生', parentId: 1, url: '/School/Student' }),
    ],
  }),
  menuNode({
    id: 4,
    name: 'Admin',
    displayName: '系统管理',
    parentId: 0,
    url: '/Admin',
    children: [
      menuNode({ id: 5, name: 'User', displayName: '用户', parentId: 4, url: '/Admin/User' }),
    ],
  }),
];

describe('菜单工具', () => {
  it('扁平化包含所有层级', () => {
    expect(flattenMenus(menus).map((item) => item.name)).toEqual(['School', 'Class', 'Student', 'Admin', 'User']);
  });

  it('关键字过滤保留祖先链', () => {
    const result = filterMenus(menus, '学');
    expect(result).toHaveLength(1);
    expect(result[0].displayName).toBe('教务系统');
    expect(result[0].children?.map((item) => item.displayName)).toEqual(['学生']);
  });

  it('目录命中时保留完整子树', () => {
    const result = filterMenus(menus, '教务');
    expect(result[0].children).toHaveLength(2);
  });

  it('空关键字返回原树', () => {
    expect(filterMenus(menus, '  ')).toBe(menus);
  });

  it('面包屑链按路径回溯', () => {
    expect(findMenuChain(menus, '/School/Student').map((item) => item.displayName)).toEqual(['教务系统', '学生']);
    expect(findMenuChain(menus, '/Unknown')).toEqual([]);
  });

  it('后端菜单不带前导斜杠时也能命中链路', () => {
    const list = [
      menuNode({
        id: 9,
        name: 'Admin',
        displayName: '系统管理',
        parentId: 0,
        url: 'Admin',
        children: [
          menuNode({ id: 10, name: 'User', displayName: '用户', parentId: 9, url: 'Admin/User' }),
        ],
      }),
    ];
    expect(findMenuChain(list, '/Admin/User').map((item) => item.displayName)).toEqual(['系统管理', '用户']);
    expect(findMenuByUrl(list, '/Admin/User')?.name).toBe('User');
  });

  it('叶子菜单只含有 URL 的节点', () => {
    expect(leafMenus(menus).map((item) => item.url)).toEqual(['/School', '/School/Class', '/School/Student', '/Admin', '/Admin/User']);
  });

  it('FontAwesome 图标解析为 TDesign 组件', () => {
    expect(resolveMenuIcon('fa-user')).toBeTruthy();
    expect(resolveMenuIcon('User')).toBe(resolveMenuIcon('fa-user'));
    expect(resolveMenuIcon('UserFilled')).not.toBe(resolveMenuIcon('User'));
    expect(resolveMenuIcon('fa-unknown')).toBeUndefined();
    expect(resolveMenuIcon(undefined)).toBeUndefined();
  });

  it('Element Plus 菜单图标互不重复', () => {
    const names = ['Monitor', 'User', 'UserFilled', 'CirclePlus', 'Operation', 'Menu', 'Timer', 'Tools', 'DataBoard', 'Odometer', 'DataLine', 'Star', 'Document', 'Clock'];
    const icons = names.map((name) => resolveMenuIcon(name));
    expect(icons.every(Boolean)).toBe(true);
    expect(new Set(icons).size).toBe(names.length);
  });

  it('拼音与首字母参与菜单搜索', () => {
    const list = [
      menuNode({
        id: 6,
        name: 'Student',
        displayName: '学生',
        parentId: 0,
        url: '/School/Student',
        pinYin: 'xuesheng',
        initials: 'xs',
      }),
    ];
    expect(filterMenus(list, 'xuesheng')).toHaveLength(1);
    expect(filterMenus(list, 'xs')).toHaveLength(1);
  });

  it('~ 根菜单不进入快捷搜索，但保留子节点', () => {
    const list = [
      menuNode({
        id: 7,
        name: '~group',
        displayName: '分组',
        parentId: 0,
        url: '',
        children: [
          menuNode({ id: 8, name: 'User', displayName: '用户', parentId: 7, url: '/Admin/User' }),
        ],
      }),
    ];
    expect(isQuickHiddenMenu(list[0])).toBe(true);
    expect(filterMenus(list, '用户').map((item) => item.name)).toEqual(['User']);
    expect(filterQuickMenus(list).map((item) => item.name)).toEqual(['User']);
  });

  it('按 URL 查找菜单并识别后缀路径', () => {
    expect(findMenuByUrl(menus, '/School/Student')?.name).toBe('Student');
    expect(findMenuByUrl(menus, '/School/Student/Detail')?.name).toBe('Student');
    expect(findMenuByUrl(menus, '/unknown')).toBeUndefined();
  });

  it('列表页头按 URL 精确匹配菜单，短路径不抢占', () => {
    const list = [
      menuNode({
        id: 1,
        name: 'Admin',
        displayName: '系统管理',
        parentId: 0,
        url: '/Admin',
        remark: '后台管理',
        children: [
          menuNode({ id: 2, name: 'User', displayName: '用户', parentId: 1, url: '/Admin/User', remark: '  用户列表说明  ' }),
        ],
      }),
    ];
    const menu = findMenuByExactUrl(list, '/admin/user/');
    expect(menu?.name).toBe('User');
    expect(menuTitleOf(menu)).toBe('用户');
    expect(menuRemarkOf(menu)).toBe('用户列表说明');
  });

  it('同 URL 隐藏菜单排在前面时优先可见菜单', () => {
    const list = [
      menuNode({ id: 1, name: 'HiddenUser', displayName: '隐藏用户', parentId: 0, url: '/Admin/User', visible: false }),
      menuNode({ id: 2, name: 'User', displayName: '用户', parentId: 0, url: '/Admin/User' }),
    ];
    expect(findMenuByExactUrl(list, '/Admin/User')?.name).toBe('User');
  });

  it('displayName 纯空白时回退 name', () => {
    const item = menuNode({ id: 1, name: ' User ', displayName: '  \t  ', parentId: 0, url: '/Admin/User' });
    expect(menuTitleOf(item)).toBe('User');
    expect(menuTitleOf(menuNode({ id: 2, name: '  ', displayName: '  ', parentId: 0, url: '/Admin/Blank' }))).toBe('');
  });

  it('列表页头对嵌套/别名路由回退到最长前缀菜单', () => {
    const list = [
      menuNode({ id: 1, name: 'Admin', displayName: '系统管理', parentId: 0, url: '/Admin' }),
      menuNode({ id: 2, name: 'TenantUser', displayName: '租户成员', parentId: 1, url: '/Admin/TenantUser', visible: false }),
    ];
    expect(findMenuByExactUrl(list, '/Admin/TenantUser/Manage')).toBeUndefined();
    expect(findMenuForPageHeader(list, '/Admin/TenantUser/Manage')?.name).toBe('TenantUser');
    expect(findMenuForPageHeader(list, '/Admin/TenantUser')?.name).toBe('TenantUser');
    expect(findMenuForPageHeader(list, '/Admin/Other')?.name).toBe('Admin');
    expect(findMenuForPageHeader(list, '/Unknown')).toBeUndefined();
  });

  it('列表页头不把更短路径当作当前菜单，原后缀匹配保持不变', () => {
    expect(findMenuByExactUrl(menus, '/Admin/User/Detail')).toBeUndefined();
    expect(findMenuByUrl(menus, '/Admin/User/Detail')?.name).toBe('User');
  });

  it('菜单描述缺失或纯空白时返回空串', () => {
    const list = [
      menuNode({ id: 1, name: 'User', displayName: '用户', parentId: 0, url: '/Admin/User' }),
      menuNode({ id: 2, name: 'Role', displayName: '角色', parentId: 0, url: '/Admin/Role', remark: ' \t\r\n ' }),
    ];
    expect(menuRemarkOf(findMenuByExactUrl(list, '/Admin/User'))).toBe('');
    expect(menuRemarkOf(findMenuByExactUrl(list, '/Admin/Role'))).toBe('');
    expect(menuTitleOf(findMenuByExactUrl(list, '/Admin/Role'))).toBe('角色');
  });

  it('菜单名为空时不渲染标题', () => {
    expect(menuTitleOf(undefined)).toBe('');
    expect(menuTitleOf(menuNode({ id: 1, name: 'User', displayName: '', parentId: 0, url: '/Admin/User' }))).toBe('User');
  });

  it('混合布局根菜单与侧栏子菜单', () => {
    expect(topMenus(menus).map((item) => item.name)).toEqual(['School', 'Admin']);
    expect(mixSideMenus(menus, 1).map((item) => item.name)).toEqual(['Class', 'Student']);
    expect(mixSideMenus(menus, null).map((item) => item.name)).toEqual(['School', 'Admin']);
  });
});

describe('历史根路径前缀兼容', () => {
  it('~/ 与 /~/ 前缀均归一化为站内绝对路径，保留大小写', () => {
    expect(normalizeRouteUrl('~/Admin/User')).toBe('/Admin/User');
    expect(normalizeRouteUrl('/~/Admin/Log?userId=1')).toBe('/Admin/Log?userId=1');
    expect(normalizeRouteUrl('Admin/Log')).toBe('/Admin/Log');
    expect(normalizeRouteUrl('/Admin/Log')).toBe('/Admin/Log');
    expect(normalizeRouteUrl('https://example.test/a')).toBe('https://example.test/a');
    expect(normalizeRouteUrl('')).toBe('');
  });

  it('带历史前缀的菜单仍能匹配当前路由与查找链路', () => {
    const child = menuNode({ id: 2, name: 'User', displayName: '用户', parentId: 1, url: '~/Admin/User' });
    const legacy = menuNode({
      id: 1,
      name: 'Log',
      displayName: '操作日志',
      parentId: 0,
      url: '/~/Admin/Log',
      children: [child],
    });
    expect(findMenuByUrl([legacy, child], '/Admin/Log')).toBe(legacy);
    expect(findMenuChain([legacy, child], '/Admin/User').map((item) => item.name)).toEqual(['Log', 'User']);
  });
});

describe('菜单搜索 searchable', () => {
  const tree = [
    menuNode({
      id: 1,
      name: 'Admin',
      displayName: '系统管理',
      parentId: 0,
      url: '/Admin',
      children: [
        menuNode({ id: 2, name: 'User', displayName: '用户', parentId: 1, url: '/Admin/User', pinYin: 'yonghu', initials: 'yh' }),
        menuNode({ id: 3, name: 'TenantUser', displayName: '租户成员', parentId: 1, url: '/Admin/TenantUser', visible: false, searchable: false, pinYin: 'zuhuchengyuan', initials: 'zhcy' }),
        menuNode({ id: 4, name: 'Audit', displayName: '审计成员', parentId: 1, url: '/Admin/Audit', searchable: false }),
        menuNode({ id: 5, name: 'Ghost', displayName: '隐藏页', parentId: 1, url: '/Admin/Ghost', visible: false }),
        menuNode({ id: 6, name: 'Role', displayName: '角色', parentId: 1, url: '/Admin/Role', searchable: true }),
      ],
    }),
  ];

  it('仅显式 searchable=false 不参与搜索，未标记与 true 保持参与', () => {
    expect(isMenuSearchable(tree[0].children![0])).toBe(true);
    expect(isMenuSearchable(tree[0].children![1])).toBe(false);
    expect(isMenuSearchable(tree[0].children![4])).toBe(true);
    expect(isMenuSearchable(undefined)).toBe(false);
  });

  it('搜索候选排除 searchable=false，未标记的隐藏菜单沿用既有行为', () => {
    const entries = buildMenuSearchEntries(tree);
    expect(entries.map((item) => item.url)).toEqual(['/Admin', '/Admin/User', '/Admin/Role']);
    expect(searchMenuEntries(entries, '成员')).toEqual([]);
    expect(searchMenuEntries(entries, 'zhcy')).toEqual([]);
    expect(searchMenuEntries(entries, 'zuhu')).toEqual([]);
    expect(searchMenuEntries(entries, 'yh').map((item) => item.url)).toEqual(['/Admin/User']);
  });

  it('侧栏关键字过滤不命中 searchable=false，命中分组时也不带出这些子菜单', () => {
    expect(filterMenus(tree, '成员')).toEqual([]);
    expect(filterMenus(tree, 'zhcy')).toEqual([]);
    const byGroup = filterMenus(tree, '系统管理');
    expect(byGroup[0].children?.map((item) => item.name)).toEqual(['User', 'Ghost', 'Role']);
    const byChild = filterMenus(tree, 'yh');
    expect(byChild[0].children?.map((item) => item.name)).toEqual(['User']);
  });

  it('searchable=false 仍保留在菜单树中，页头匹配、面包屑与路由链路不变', () => {
    expect(findMenuForPageHeader(tree, '/Admin/TenantUser/Manage')?.name).toBe('TenantUser');
    expect(findMenuByExactUrl(tree, '/Admin/TenantUser')?.name).toBe('TenantUser');
    expect(findMenuChain(tree, '/Admin/Audit').map((item) => item.name)).toEqual(['Admin', 'Audit']);
    expect(findMenuByUrl(tree, '/Admin/TenantUser')?.name).toBe('TenantUser');
    expect(leafMenus(tree).map((item) => item.name)).toContain('TenantUser');
  });

  describe('禁搜目录下的可搜项', () => {
    const nested = [
      menuNode({
        id: 10,
        name: 'Ops',
        displayName: '运维中心',
        parentId: 0,
        url: '/Ops',
        children: [
          menuNode({
            id: 11,
            parentId: 10,
            name: 'Internal',
            displayName: '内部专区',
            url: '/Ops/Internal',
            searchable: false,
            pinYin: 'neibuzhuanqu',
            initials: 'nbzq',
            children: [menuNode({ id: 12, parentId: 11, name: 'Job', displayName: '定时作业', url: '/Ops/Internal/Job', pinYin: 'dingshizuoye', initials: 'dszy' })],
          }),
          menuNode({ id: 13, parentId: 10, name: 'Log', displayName: '日志', url: '/Ops/Log' }),
        ],
      }),
    ];

    it('只命中上级目录时，不把禁搜目录（及其可搜子项）带回', () => {
      const result = filterMenus(nested, '运维');
      expect(result).toHaveLength(1);
      expect(result[0].children?.map((item) => item.name)).toEqual(['Log']);
    });

    it('直接命中禁搜目录下的可搜项时，禁搜目录仅作为祖先保留结构', () => {
      const result = filterMenus(nested, 'dszy');
      expect(result[0].children?.map((item) => item.name)).toEqual(['Internal']);
      expect(result[0].children?.[0].children?.map((item) => item.name)).toEqual(['Job']);
    });

    it('输入禁搜目录名不会命中其子项，可搜祖先名和子项自身名称仍然命中', () => {
      const entries = buildMenuSearchEntries(nested);
      const job = entries.find((item) => item.url === '/Ops/Internal/Job')!;
      // 展示路径保留完整层级，匹配路径不含禁搜祖先
      expect(job.path).toBe('运维中心 / 内部专区 / 定时作业');
      expect(job.searchPath).toBe('运维中心 / 定时作业');

      expect(searchMenuEntries(entries, '内部专区')).toEqual([]);
      expect(searchMenuEntries(entries, 'neibuzhuanqu')).toEqual([]);
      expect(searchMenuEntries(entries, 'nbzq')).toEqual([]);
      expect(searchMenuEntries(entries, '定时').map((item) => item.url)).toEqual(['/Ops/Internal/Job']);
      expect(searchMenuEntries(entries, 'dszy').map((item) => item.url)).toEqual(['/Ops/Internal/Job']);
      expect(searchMenuEntries(entries, '运维').map((item) => item.url)).toEqual(['/Ops', '/Ops/Internal/Job', '/Ops/Log']);
    });
  });
});
