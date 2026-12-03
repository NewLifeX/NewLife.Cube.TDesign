/**
 * LOV（值集）选项加载。
 *
 * 值集分两类（与后端 LovController 对应）：
 * - Enum.*：枚举型值集，选项由 /Admin/Lov/Meta 内联返回；失败时回退 /Cube/Lookup
 * - List.*：列表型值集，先取 Meta 拿到 valueField/labelField，再经 /Admin/Lov/ListData 代理查询
 *
 * 有 dataSource 的字段优先用本地字典，不发起请求。
 */
import type { DataField } from '@newlifex/cube';

/** 值集请求所需的最小客户端接口（AxiosInstance 结构兼容） */
export interface LovClient {
  get(url: string, config?: { params?: Record<string, unknown> }): Promise<{ data?: any }>;
  post(url: string, data?: unknown): Promise<{ data?: any }>;
}

/** 值集选项 */
export interface LovOption {
  /** 选项值（统一字符串） */
  value: string;
  /** 显示文本 */
  label: string;
  /** 父级值（枚举级联过滤） */
  parent?: string | null;
}

/** 值集类型 */
export type LovType = 'ENUM' | 'LIST' | null;

/** 解析值集编码前缀 */
export function resolveLovType(lovCode?: string | null): LovType {
  if (!lovCode) return null;
  const prefix = lovCode.split('.')[0];
  if (prefix === 'Enum') return 'ENUM';
  if (prefix === 'List') return 'LIST';
  return null;
}

/** 从字典构建选项（键全为字符串） */
export function optionsFromDataSource(dataSource?: Record<string, string> | null): LovOption[] {
  if (!dataSource) return [];
  return Object.entries(dataSource).map(([value, label]) => ({ value: String(value), label: String(label) }));
}

/** Meta 响应中的选项结构（兼容 PascalCase/camelCase） */
interface RawOption {
  value?: unknown;
  label?: unknown;
  parent?: unknown;
  Value?: unknown;
  Label?: unknown;
  Parent?: unknown;
}

/** List 型值集元数据 */
interface LovListMeta {
  valueField?: string | null;
  labelField?: string | null;
}

function pick(source: Record<string, unknown> | null | undefined, names: string[]): unknown {
  if (!source) return undefined;
  for (const name of names) {
    if (name in source && source[name] !== undefined) return source[name];
  }
  return undefined;
}

function normalizeOption(item: RawOption): LovOption | null {
  const value = item.value ?? item.Value;
  const label = item.label ?? item.Label;
  if (value === undefined || value === null) return null;
  const parent = item.parent ?? item.Parent;
  return {
    value: String(value),
    label: label === undefined || label === null ? String(value) : String(label),
    parent: parent === undefined ? null : (parent === null ? null : String(parent)),
  };
}

/** 值集加载器（按编码缓存，换用户/语言时清空） */
export interface LovLoader {
  /** 加载字段选项 */
  load(field: DataField): Promise<LovOption[]>;
  /** 清空缓存 */
  clear(): void;
}

/** 创建值集加载器 */
export function createLovLoader(client: LovClient): LovLoader {
  const cache = new Map<string, LovOption[]>();

  async function loadEnum(lovCode: string): Promise<LovOption[]> {
    try {
      const res = await client.get('/Admin/Lov/Meta', { params: { lovCode } });
      const metas = (res.data?.data ?? []) as Array<Record<string, unknown>>;
      const meta = metas.find((item) => String(item.type ?? '').toUpperCase() === 'ENUM');
      const options = (meta?.options ?? []) as RawOption[];
      const mapped = options.map(normalizeOption).filter((item): item is LovOption => !!item);
      if (mapped.length) return mapped;
    } catch {
      /* 回退 Lookup */
    }

    try {
      const res = await client.get('/Cube/Lookup', { params: { codes: lovCode } });
      const source = res.data?.data ?? {};
      const list = (source?.[lovCode] ?? []) as RawOption[];
      return list.map(normalizeOption).filter((item): item is LovOption => !!item);
    } catch {
      return [];
    }
  }

  async function loadList(lovCode: string): Promise<LovOption[]> {
    let valueField = 'id';
    let labelField = 'name';
    try {
      const metaRes = await client.get('/Admin/Lov/Meta', { params: { lovCode } });
      const metas = (metaRes.data?.data ?? []) as Array<Record<string, unknown>>;
      const meta = metas.find((item) => String(item.type ?? '').toUpperCase() === 'LIST') as Record<string, unknown> | undefined;
      const listMeta = meta as LovListMeta | undefined;
      if (listMeta?.valueField) valueField = listMeta.valueField;
      if (listMeta?.labelField) labelField = listMeta.labelField;
    } catch {
      /* 使用默认键 */
    }

    try {
      const res = await client.post('/Admin/Lov/ListData', { lovCode, pageNum: 1, pageSize: 100 });
      const rows = (res.data?.data ?? []) as Array<Record<string, unknown>>;
      return rows
        .map((row) => {
          const value = pick(row, [valueField, 'id', 'Id', 'value', 'Value']);
          const label = pick(row, [labelField, 'name', 'Name', 'label', 'Label']);
          if (value === undefined || value === null) return null;
          return { value: String(value), label: label === undefined || label === null ? String(value) : String(label) } as LovOption;
        })
        .filter((item): item is LovOption => !!item);
    } catch {
      return [];
    }
  }

  return {
    async load(field: DataField): Promise<LovOption[]> {
      const local = optionsFromDataSource(field.dataSource);
      if (local.length) return local;
      const code = field.lovCode;
      if (!code) return [];
      const cached = cache.get(code);
      if (cached) return cached;

      const type = resolveLovType(code);
      const options = type === 'LIST' ? await loadList(code) : await loadEnum(code);
      cache.set(code, options);
      return options;
    },
    clear() {
      cache.clear();
    },
  };
}
