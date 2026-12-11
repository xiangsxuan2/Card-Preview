/**
 * 埋点（docs/新手傻瓜化改造方案.md §6）：事件登记 / 校验 / 汇总。
 *
 * 约束：
 * - 纯核心：不访问存储、平台 API 或时钟；事件时间 `t` 由 UI 传入。
 * - 解析永不抛异常：坏事件被丢弃，坏字段被清理，数组按上限截断。
 * - 只用于“验证推荐纪律”，不参与规则与计分。
 *
 * 事件名与字段口径见 §6 必埋事件表；本文件是唯一事实源。
 */

                                                              

/** 一条埋点：`n` 事件名，`t` 毫秒时间戳（来自 Pal.now），其余为扁平字段。 */
                              
            
            
                                  
  

/** 必埋事件（§6）。未知事件名一律丢弃，避免存档被脏数据撑大。 */
export const TELEMETRY_EVENT_NAMES = [
  'run_start',
  'hand_play',
  'discard',
  'recommend_show',
  'recommend_accept',
  'recommend_hidden',
  'shop_enter',
  'shop_buy',
  'shop_reroll',
  'shop_leave',
  'shop_recommend_show',
  'shop_recommend_accept',
  'blind_fail',
  'retry',
  'autoplay',
  'howto_open',
  'run_end',
]         ;

                                                                   

/** 单档保留的事件条数上限：300 条 × 约 120 字节 ≈ 36KB，留足 100KB 存档余量。 */
export const TELEMETRY_CAP = 300;

/** 单条字段的字符串长度上限，防止异常文案把存档撑爆。 */
const FIELD_MAX_CHARS = 48;

/** §1 / §6 的验收阈值：推荐出现率、采纳率、改选更低分比例。 */
export const TELEMETRY_TARGETS = {
  /** 第 4 局起：推荐出现率 15–30% */
  showRateMin: 0.15,
  showRateMax: 0.3,
  /** 推荐出现时采纳率 ≥ 75% */
  acceptRateMin: 0.75,
  /** 出现后改选且分数更低 < 10% */
  lowerPickMax: 0.1,
}         ;

const KNOWN = new Set        (TELEMETRY_EVENT_NAMES);

function isField(value         )                          {
  return (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value))
  );
}

/** 只保留已知事件 + 合法字段；字符串截断，非有限数字丢弃。 */
function sanitizeEvent(input         )                        {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return null;
  const raw = input                           ;
  const name = raw.n;
  const time = raw.t;
  if (typeof name !== 'string' || !KNOWN.has(name)) return null;
  if (typeof time !== 'number' || !Number.isFinite(time) || time < 0) return null;

  const event                 = { n: name, t: Math.floor(time) };
  for (const key of Object.keys(raw)) {
    if (key === 'n' || key === 't') continue;
    const value = raw[key];
    if (!isField(value)) continue;
    event[key] = typeof value === 'string' ? value.slice(0, FIELD_MAX_CHARS) : value;
  }
  return event;
}

/** 读档入口：任何输入都返回可用数组（最多 TELEMETRY_CAP 条，保留最新）。 */
export function normalizeTelemetryEvents(input         )                   {
  if (!Array.isArray(input)) return [];
  const events                   = [];
  for (const raw of input) {
    const event = sanitizeEvent(raw);
    if (event) events.push(event);
  }
  return events.slice(-TELEMETRY_CAP);
}

/** 记一条事件：返回新数组（不修改入参），超过上限丢最旧的。 */
export function appendTelemetryEvent(
  events                           ,
  event                ,
)                   {
  const clean = sanitizeEvent(event);
  if (!clean) return events.slice(-TELEMETRY_CAP);
  return [...events, clean].slice(-TELEMETRY_CAP);
}

/**
 * 盲注结束时回填「这一关有没有过」：
 * 推荐相关的三条事件都带上 `b`（Ante:盲注）标记，等本关结束才知道结果。
 * 纯函数：返回新数组，只给尚未回填的事件补 `blindPassed`。
 */
export function markBlindOutcome(
  events                           ,
  blindKey        ,
  passed         ,
)                   {
  const targets = new Set        (['recommend_show', 'recommend_hidden', 'recommend_accept']);
  return events.map((event) => {
    if (event.b !== blindKey || !targets.has(event.n) || event.blindPassed !== undefined) {
      return event;
    }
    return { ...event, blindPassed: passed };
  });
}

                                
                 
               
                       
               
                    
                   
                            
                        
                              
                         
                
                                                   
                 
                   
                  
                     
                            
                   
                   
                     
                     
                         
                       
                           
                  
                                  
                    
                     
                     
                    
                   
                      
                         
                     
  

function num(event                , key        )         {
  const value = event[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function boolean(event                , key        )          {
  return event[key] === true;
}

function ratio(part        , total        )         {
  return total > 0 ? part / total : 0;
}

function median(values                   )         {
  if (values.length === 0) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

/** 汇总埋点，算出 §1 / §6 需要的 4 个数与漏斗基础量。 */
export function summarizeTelemetry(events                           )                   {
  const result                   = {
    events: events.length,
    runs: 0,
    runsFinished: 0,
    wins: 0,
    handPlays: 0,
    discards: 0,
    teachingShows: 0,
    decisionPoints: 0,
    shows: 0,
    showsByTier: { decisive: 0, clear: 0 },
    hidden: 0,
    showRate: 0,
    leads: [],
    medianLead: 0,
    recPlays: 0,
    accepted: 0,
    acceptRate: 0,
    choseBelow: 0,
    choseBelowRate: 0,
    hiddenFailed: 0,
    hiddenFailedRate: 0,
    retries: 0,
    autoplays: 0,
    howtoOpens: 0,
    shopEnters: 0,
    shopShows: 0,
    shopBuys: 0,
    shopAccepts: 0,
    shopAcceptRate: 0,
    blindFails: 0,
  };

  for (const event of events) {
    switch (event.n) {
      case 'run_start':
        result.runs += 1;
        break;
      case 'run_end':
        result.runsFinished += 1;
        if (boolean(event, 'won')) result.wins += 1;
        break;
      case 'hand_play': {
        result.handPlays += 1;
        // 托管出牌不是玩家决策：保留 handPlays 计数，但不计入采纳率分母。
        if (boolean(event, 'autoplay')) break;
        const tier = event.tier;
        if (tier === 'decisive' || tier === 'clear' || tier === 'teaching') {
          result.recPlays += 1;
          if (boolean(event, 'accepted')) result.accepted += 1;
          if (boolean(event, 'choseBelow')) result.choseBelow += 1;
        }
        break;
      }
      case 'discard':
        result.discards += 1;
        break;
      case 'recommend_show': {
        if (boolean(event, 'teaching')) {
          result.teachingShows += 1;
          break;
        }
        result.shows += 1;
        result.decisionPoints += 1;
        const tier = event.tier;
        if (tier === 'decisive') result.showsByTier.decisive += 1;
        else if (tier === 'clear') result.showsByTier.clear += 1;
        if (typeof event.lead === 'number' && Number.isFinite(event.lead)) {
          result.leads.push(event.lead);
        }
        break;
      }
      case 'recommend_hidden':
        result.hidden += 1;
        result.decisionPoints += 1;
        if (event.blindPassed === false) result.hiddenFailed += 1;
        break;
      case 'retry':
        result.retries += 1;
        break;
      case 'autoplay':
        if (event.action === 'start') result.autoplays += 1;
        break;
      case 'howto_open':
        result.howtoOpens += 1;
        break;
      case 'blind_fail':
        result.blindFails += 1;
        break;
      case 'shop_enter':
        result.shopEnters += 1;
        break;
      case 'shop_recommend_show':
        result.shopShows += 1;
        break;
      case 'shop_buy':
        result.shopBuys += 1;
        if (boolean(event, 'recommended')) result.shopAccepts += 1;
        break;
      default:
        break;
    }
  }

  result.showRate = ratio(result.shows, result.decisionPoints);
  result.acceptRate = ratio(result.accepted, result.recPlays);
  result.choseBelowRate = ratio(result.choseBelow, result.recPlays);
  result.hiddenFailedRate = ratio(result.hiddenFailed, result.hidden);
  result.shopAcceptRate = ratio(result.shopAccepts, result.shopShows);
  result.medianLead = median(result.leads);
  return result;
}

                                                                             

                              
             
                
                 
                 
                               
  

                                     
                            
                        
                  
                    
  

function showRateText(rate        )         {
  return `${(rate * 100).toFixed(1)}%`;
}

/**
 * 把汇总结果对照 §6 的验收线，产出可读的检查项。
 * 样本不足时返回 insufficient，而不是假阳性。
 */
export function telemetryChecks(
  summary                  ,
  options                        = {},
)                   {
  const minDecisions = options.minDecisions ?? 200;
  const minPlays = options.minPlays ?? 30;

  const checks                   = [];

  const showSample = summary.decisionPoints >= minDecisions;
  checks.push({
    id: 'show-rate',
    label: '第 4 局起推荐出现率',
    actual: `${showRateText(summary.showRate)}（样本 ${summary.decisionPoints} 个决策点）`,
    target: `${showRateText(TELEMETRY_TARGETS.showRateMin)}–${showRateText(TELEMETRY_TARGETS.showRateMax)}`,
    status: !showSample
      ? 'insufficient'
      : summary.showRate >= TELEMETRY_TARGETS.showRateMin &&
          summary.showRate <= TELEMETRY_TARGETS.showRateMax
        ? 'pass'
        : 'fail',
  });

  const playSample = summary.recPlays >= minPlays;
  checks.push({
    id: 'accept-rate',
    label: '推荐出现时的采纳率',
    actual: `${showRateText(summary.acceptRate)}（样本 ${summary.recPlays} 次出牌）`,
    target: `≥ ${showRateText(TELEMETRY_TARGETS.acceptRateMin)}`,
    status: !playSample
      ? 'insufficient'
      : summary.acceptRate >= TELEMETRY_TARGETS.acceptRateMin
        ? 'pass'
        : 'fail',
  });

  checks.push({
    id: 'lower-pick',
    label: '出现后改选且分数更低',
    actual: `${showRateText(summary.choseBelowRate)}（${summary.choseBelow}/${summary.recPlays}）`,
    target: `< ${showRateText(TELEMETRY_TARGETS.lowerPickMax)}`,
    status: !playSample
      ? 'insufficient'
      : summary.choseBelowRate < TELEMETRY_TARGETS.lowerPickMax
        ? 'pass'
        : 'fail',
  });

  checks.push({
    id: 'hidden-fail',
    label: '藏起推荐却没过关（仅供参考）',
    actual: `${showRateText(summary.hiddenFailedRate)}（${summary.hiddenFailed}/${summary.hidden}）`,
    target: '越低越好，无硬门槛',
    status: summary.hidden > 0 ? 'info' : 'insufficient',
  });

  return checks;
}


//# sourceURL=/home/runner/work/Card-Dev/Card-Dev/src/core/telemetry.ts