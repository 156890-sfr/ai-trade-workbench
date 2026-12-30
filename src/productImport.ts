/**
 * 产品导入解析：把外面来的产品内容（GitHub 上的球衣目录、CSV/Excel、JSON、Markdown 表格、粘贴文本）
 * 认成产品目录的行。价格一律不编造：没给就是 0（待定），导入后在目录里填。
 * 分类优先用数据里自带的联赛；没有的按队名关键词归类。
 */

export interface ParsedProduct {
  name: string;
  spec: string;
  category: string;
  unit: string;
  unitPrice: number;
  currency: string;
  moq: number;
  notes: string;
  hsCode?: string;
  leadTime?: string;
}

const KIT_WORD: Record<string, string> = {
  home: 'Home', away: 'Away', third: 'Third', fourth: 'Fourth',
  special: 'Special', retro: 'Retro', training: 'Training',
  goalkeeper: 'Goalkeeper', standard: 'Standard',
};

/** 队名关键词 → 分类（数据里没给联赛时用）。 */
const TEAM_CATEGORY: Array<[RegExp, string]> = [
  [/liverpool|利物浦|arsenal|阿森纳|manchester united|曼联|manchester city|曼城|chelsea|切尔西|tottenham|热刺|newcastle|纽卡|aston villa|维拉|leeds|利兹|fulham|富勒姆|brighton|布莱顿|crystal palace|水晶宫|west ham|西汉姆|wolves|狼队|nottingham forest|诺丁汉|bournemouth|伯恩茅斯|everton|埃弗顿|leicester|莱斯特|ipswich|伊普斯维奇|southampton|南安普顿|brentford|布伦特福德|sheffield|谢菲尔德|stoke|斯托克|hull|赫尔|derby|德比|millwall|米尔沃尔|preston|普雷斯顿|qpr|女王公园|west brom|西布朗/i, '英超'],
  [/real madrid|皇马|barcelona|巴萨|atletico|马竞|sevilla|塞维利亚|valencia|瓦伦西亚|villarreal|比利亚雷亚尔|real sociedad|皇家社会|athletic|毕尔巴鄂|getafe|赫塔费|real betis|贝蒂斯|celta|塞尔塔|espanyol|西班牙人|mallorca|马略卡|osasuna|奥萨苏纳|girona|赫罗纳/i, '西甲'],
  [/inter|国米|ac milan|米兰|juventus|尤文|napoli|那不勒斯|roma|罗马|lazio|拉齐奥|atalanta|亚特兰大|fiorentina|佛罗伦萨|torino|都灵|udinese|乌迪内斯|bologna|博洛尼亚|genoa|热那亚|sampdoria|桑普多利亚/i, '意甲'],
  [/bayern|拜仁|dortmund|多特|leipzig|莱比锡|leverkusen|勒沃库森|frankfurt|法兰克福|wolfsburg|沃尔夫斯堡|gladbach|门兴|schalke|沙尔克|stuttgart|斯图加特|hamburg|汉堡|werder|不莱梅|hoffenheim|霍芬海姆/i, '德甲'],
  [/psg|巴黎|paris saint|marseille|马赛|lyon|里昂|monaco|摩纳哥|lille|里尔|nice|尼斯|rennes|雷恩|lens|朗斯|nantes|南特|toulouse|图卢兹/i, '法甲'],
  [/england|英格兰|france|法国|germany|德国|spain|西班牙|brazil|巴西|argentina|阿根廷|portugal|葡萄牙|italy|意大利|netherlands|荷兰|belgium|比利时|croatia|克罗地亚|japan|日本|korea|韩国|mexico|墨西哥|usa|美国|uruguay|乌拉圭/i, '国家队'],
  [/boca|博卡|river plate|河床|flamengo|弗拉门戈|palmeiras|帕尔梅拉斯|santos|桑托斯|corinthians|科林蒂安|sao paulo|圣保罗|gremio|格雷米奥|independiente|独立队|racing|竞技队|penarol|佩纳罗尔|nacional|民族队|colo|科洛科洛/i, '南美俱乐部'],
];

export function classifyCategory(name: string, spec: string): string {
  const hay = `${name} ${spec}`;
  for (const [re, cat] of TEAM_CATEGORY) if (re.test(hay)) return cat;
  return '其他俱乐部';
}

function num(v: unknown): number {
  const n = Number(String(v ?? '').replace(/[^0-9.\-]/g, ''));
  return Number.isFinite(n) && n >= 0 ? n : 0;
}
function str(v: unknown): string {
  return String(v ?? '').trim();
}

/** GitHub 球衣目录 catalog.json 里的一条相册 → 一个产品。 */
function albumToProduct(a: Record<string, unknown>): ParsedProduct | null {
  const teamEn = str(a.teamEn);
  const team = str(a.team);
  if (!teamEn && !team) return null;
  const kitEn = str(a.kitTypeEn).toLowerCase();
  const kitWord = KIT_WORD[kitEn] || 'Standard';
  const versionEn = str(a.versionEn).toLowerCase();
  const versionTag = versionEn === 'fan' ? ', Fan Version' : versionEn === 'player' ? ', Player Version' : '';
  const name = `${teamEn || team} ${kitWord} Replica Football Jersey${versionTag}`;
  const kitType = str(a.kitType);
  const version = str(a.version);
  const spec = [team, kitType, version && version !== '标准版' ? version : ''].filter(Boolean).join(' ');
  const views = Array.isArray(a.viewsAvailable) ? (a.viewsAvailable as string[]).join('、') : '';
  return {
    name,
    spec,
    category: str(a.league) || classifyCategory(name, spec),
    unit: 'sets',
    unitPrice: 0,
    currency: 'USD',
    moq: 0,
    notes: `相册 ${str(a.albumId)} · ${num(a.photoCount)} 张图${views ? `（${views}）` : ''}`,
  };
}

/** seo-export.csv 里的图片行按相册分组 → 产品（取每组第一行的联赛/球队/款式）。 */
function seoRowsToProducts(rows: Array<Record<string, string>>): ParsedProduct[] {
  const groups = new Map<string, Record<string, string>>();
  for (const r of rows) {
    const albumId = str(r.albumId);
    if (!albumId || groups.has(albumId)) continue;
    groups.set(albumId, r);
  }
  const out: ParsedProduct[] = [];
  for (const [albumId, r] of groups) {
    const teamEn = str(r.teamEn);
    const team = str(r.team);
    if (!teamEn && !team) continue;
    const kitType = str(r.kitType);
    const kitEn = KIT_WORD[kitType === '主场' ? 'home' : kitType === '客场' ? 'away' : kitType === '第三客场' ? 'third' : kitType === '第四客场' ? 'fourth' : kitType === '特别版' ? 'special' : kitType === '复古' ? 'retro' : kitType === '训练' ? 'training' : kitType === '门将' ? 'goalkeeper' : 'standard'] || 'Standard';
    const version = str(r.version);
    const versionTag = /球迷版|fan/i.test(version) ? ', Fan Version' : /球员版|player/i.test(version) ? ', Player Version' : '';
    const name = `${teamEn || team} ${kitEn} Replica Football Jersey${versionTag}`;
    const spec = [team, kitType, version && version !== '标准版' ? version : ''].filter(Boolean).join(' ');
    out.push({
      name,
      spec,
      category: str(r.league) || classifyCategory(name, spec),
      unit: 'sets',
      unitPrice: 0,
      currency: 'USD',
      moq: 0,
      notes: `相册 ${albumId}`,
    });
  }
  return out;
}

/** 通用列名映射（中英都认）。 */
const COLS: Array<[string[], keyof ParsedProduct]> = [
  [['品名', '产品', 'name', 'product', 'productname', 'title'], 'name'],
  [['规格', '规格型号', 'spec', 'specification', 'model'], 'spec'],
  [['分类', '联赛', 'category', 'league', 'cat'], 'category'],
  [['单位', 'unit'], 'unit'],
  [['单价', '价格', '批发价', 'price', 'unitprice'], 'unitPrice'],
  [['币种', 'currency'], 'currency'],
  [['起订量', 'moq', 'minorder', 'moq数量'], 'moq'],
  [['备注', 'notes', 'note', 'remark'], 'notes'],
  [['hs编码', 'hscode', 'hs'], 'hsCode'],
  [['交期', 'leadtime', 'lead time'], 'leadTime'],
];

function mapRow(row: Record<string, unknown>): ParsedProduct | null {
  const norm: Record<string, string> = {};
  for (const [k, v] of Object.entries(row)) norm[k.trim().toLowerCase().replace(/[\s_]+/g, '')] = str(v);
  const get = (keys: string[]) => {
    for (const k of keys) {
      const nk = k.toLowerCase().replace(/[\s_]+/g, '');
      if (norm[nk] !== undefined && norm[nk] !== '') return norm[nk];
    }
    return '';
  };
  const name = get(COLS[0][0]);
  if (!name) return null;
  const spec = get(COLS[1][0]);
  const category = get(COLS[2][0]) || classifyCategory(name, spec);
  const price = num(get(COLS[4][0]));
  return {
    name,
    spec,
    category,
    unit: get(COLS[3][0]) || 'sets',
    unitPrice: price,
    currency: get(COLS[5][0]) || 'USD',
    moq: num(get(COLS[6][0])),
    notes: get(COLS[7][0]),
    hsCode: get(COLS[8][0]) || undefined,
    leadTime: get(COLS[9][0]) || undefined,
  };
}

/** 简易 CSV 解析（认引号、逗号、换行）。 */
export function parseCsv(text: string): Array<Record<string, string>> {
  const rows: string[][] = [];
  let cur: string[] = [];
  let field = '';
  let inQuote = false;
  const t = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (inQuote) {
      if (ch === '"') {
        if (t[i + 1] === '"') { field += '"'; i++; } else inQuote = false;
      } else field += ch;
    } else if (ch === '"') inQuote = true;
    else if (ch === ',') { cur.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && t[i + 1] === '\n') i++;
      cur.push(field); field = '';
      if (cur.some((c) => c.trim() !== '')) rows.push(cur);
      cur = [];
    } else field += ch;
  }
  if (field !== '' || cur.length) { cur.push(field); rows.push(cur); }
  if (!rows.length) return [];
  const header = rows[0].map((h) => h.trim());
  return rows.slice(1).map((r) => {
    const o: Record<string, string> = {};
    header.forEach((h, i) => { o[h] = (r[i] ?? '').trim(); });
    return o;
  });
}

/** Markdown 表格（| 品名 | 规格 | … |）→ 行。 */
function parseMdTable(text: string): Array<Record<string, string>> {
  const lines = text.split('\n').map((l) => l.trim()).filter((l) => l.startsWith('|') && l.endsWith('|'));
  if (lines.length < 2) return [];
  const cells = (l: string) => l.slice(1, -1).split('|').map((c) => c.trim());
  const header = cells(lines[0]);
  if (!/^[-: |]+$/.test(lines[1].replace(/\|/g, '')) && !lines[1].includes('---')) return [];
  return lines.slice(2).map((l) => {
    const o: Record<string, string> = {};
    cells(l).forEach((c, i) => { o[header[i] || `col${i}`] = c; });
    return o;
  });
}

export interface ParseResult {
  products: ParsedProduct[];
  format: string;
  error?: string;
}

/** 主入口：任意文本 → 产品列表。 */
export function parseProductsFromText(text: string, fileName = ''): ParseResult {
  const t = text.trim();
  if (!t) return { products: [], format: '', error: '内容是空的' };
  // JSON
  if (t.startsWith('{') || t.startsWith('[')) {
    try {
      const j = JSON.parse(t);
      if (j && Array.isArray(j.albums)) {
        const products = j.albums.map(albumToProduct).filter((p: ParsedProduct | null): p is ParsedProduct => !!p);
        return { products, format: `GitHub 球衣目录 catalog.json（${products.length} 款相册）` };
      }
      if (Array.isArray(j)) {
        const products = j.map((r: unknown) => (typeof r === 'object' && r ? mapRow(r as Record<string, unknown>) : null)).filter((p): p is ParsedProduct => !!p);
        return { products, format: `JSON 数组（${products.length} 条）` };
      }
      return { products: [], format: 'JSON', error: '这个 JSON 里没找到产品数组或 albums' };
    } catch {
      return { products: [], format: 'JSON', error: 'JSON 解析失败，请检查格式' };
    }
  }
  // Markdown 表格
  if (t.includes('|') && t.split('\n').some((l) => l.includes('---'))) {
    const rows = parseMdTable(t);
    const products = rows.map(mapRow).filter((p): p is ParsedProduct => !!p);
    if (products.length) return { products, format: `Markdown 表格（${products.length} 条）` };
  }
  // CSV（第一行是表头）
  const firstLine = t.split('\n')[0] || '';
  if (firstLine.includes(',')) {
    const rows = parseCsv(t);
    if (rows.length) {
      const keys = Object.keys(rows[0]).join(' ').toLowerCase();
      if (keys.includes('albumid') && keys.includes('league')) {
        const products = seoRowsToProducts(rows);
        return { products, format: `GitHub SEO 导出 seo-export.csv（按相册合并，${products.length} 款）` };
      }
      const products = rows.map(mapRow).filter((p): p is ParsedProduct => !!p);
      if (products.length) return { products, format: `CSV（${products.length} 条）` };
    }
  }
  void fileName;
  return { products: [], format: '', error: '没认出格式：请用 CSV、JSON、Markdown 表格，或 GitHub 球衣目录 catalog.json / seo-export.csv' };
}
