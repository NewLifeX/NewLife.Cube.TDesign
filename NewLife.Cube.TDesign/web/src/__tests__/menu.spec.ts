import { describe, expect, it } from 'vitest';
import type { MenuItem } from '@newlifex/cube';
import {
  filterMenus,
  filterQuickMenus,
  findMenuByUrl,
  findMenuChain,
  flattenMenus,
  isQuickHiddenMenu,
  leafMenus,
  mixSideMenus,
  resolveMenuIcon,
  topMenus,
} from '@/utils/menu';

const menus = [
  {
    id: 1,
    name: 'School',
    displayName: '教务系统',
    parentId: 0,
    url: '/School',
    children: [
      { id: 2, name: 'Class', displayName: '班级', parentId: 1, url: '/School/Class' },
      { id: 3, name: 'Student', displayName: '学生', parentId: 1, url: '/School/Student' },
    ],
  },
  {
    id: 4,
    name: 'Admin',
    displayName: '系统管理',
    parentId: 0,
    url: '/Admin',
    children: [{ id: 5, name: 'User', displayName: '用户', parentId: 4, url: '/Admin/User' }],
  },
] as MenuItem[];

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
      { id: 9, name: 'Admin', displayName: '系统管理', parentId: 0, url: 'Admin', children: [
        { id: 10, name: 'User', displayName: '用户', parentId: 9, url: 'Admin/User' },
      ] },
    ] as MenuItem[];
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
      { id: 6, name: 'Student', displayName: '学生', parentId: 0, url: '/School/Student', pinYin: 'xuesheng', initials: 'xs' },
    ] as MenuItem[];
    expect(filterMenus(list, 'xuesheng')).toHaveLength(1);
    expect(filterMenus(list, 'xs')).toHaveLength(1);
  });

  it('~ 根菜单不进入快捷搜索，但保留子节点', () => {
    const list = [
      {
        id: 7,
        name: '~group',
        displayName: '分组',
        parentId: 0,
        url: '',
        children: [{ id: 8, name: 'User', displayName: '用户', parentId: 7, url: '/Admin/User' }],
      },
    ] as MenuItem[];
    expect(isQuickHiddenMenu(list[0])).toBe(true);
    expect(filterMenus(list, '用户').map((item) => item.name)).toEqual(['User']);
    expect(filterQuickMenus(list).map((item) => item.name)).toEqual(['User']);
  });

  it('按 URL 查找菜单并识别后缀路径', () => {
    expect(findMenuByUrl(menus, '/School/Student')?.name).toBe('Student');
    expect(findMenuByUrl(menus, '/School/Student/Detail')?.name).toBe('Student');
    expect(findMenuByUrl(menus, '/unknown')).toBeUndefined();
  });

  it('混合布局根菜单与侧栏子菜单', () => {
    expect(topMenus(menus).map((item) => item.name)).toEqual(['School', 'Admin']);
    expect(mixSideMenus(menus, 1).map((item) => item.name)).toEqual(['Class', 'Student']);
    expect(mixSideMenus(menus, null).map((item) => item.name)).toEqual(['School', 'Admin']);
  });
});
