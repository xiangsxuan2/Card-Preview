/**
 * 抖音小游戏宿主 Pal 实现。
 *
 * 只使用 tt.getSystemInfoSync / onTouch* / storage / vibrateShort / onShow / onHide /
 * getLaunchOptionsSync；上屏 canvas 由入口用 tt.createCanvas() 负责，不在本层。
 * 所有 tt 调用都包 try/catch：任何 API 缺失或不支持都降级为 no-op 或调用方兜底，
 * 绝不让平台层抛异常导致白屏（构造期缺 tt 除外，要给出清晰错误）。
 */
             
                
             
      
             
               
                 
          
                  

                                     

const FALLBACK_WIDTH = 375;
const FALLBACK_HEIGHT = 667;

function num(value         , fallback        )         {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function positive(value         , fallback        )         {
  const n = num(value, fallback);
  return n > 0 ? n : fallback;
}

/** 离屏画布边长：取整、至少 1 像素，避免 0 尺寸画布 */
function surfaceSize(value         )         {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : 0;
  return n > 0 ? n : 1;
}

/** 边距归一：负数与 NaN 一律归零 */
function nonNegative(value         )         {
  const n = typeof value === 'number' ? value : parseFloat(String(value ?? ''));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function clamp(value        , max        )         {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return value > max ? max : value;
}

function firstTouch(list         )                   {
  if (!list || typeof list !== 'object') return null;
  const arr = list                      ;
  if (typeof arr.length !== 'number' || arr.length < 1) return null;
  const item = arr[0];
  return item && typeof item === 'object' ? (item             ) : null;
}

/** tt 触摸事件 -> 视口 CSS 坐标；clientX 优先，回退 pageX / x */
function pointOf(event           , fallbackId        )             {
  const source = event && typeof event === 'object' ? event : {};
  const touch = firstTouch(source.changedTouches) ?? firstTouch(source.touches);
  if (!touch) {
    return {
      x: num(source.clientX, num(source.pageX, num(source.x, 0))),
      y: num(source.clientY, num(source.pageY, num(source.y, 0))),
      id: fallbackId,
    };
  }
  return {
    x: num(touch.clientX, num(touch.pageX, num(touch.x, 0))),
    y: num(touch.clientY, num(touch.pageY, num(touch.y, 0))),
    id: typeof touch.identifier === 'number' ? touch.identifier : fallbackId,
  };
}

function resolveTt(ttGlobal      )            {
  if (ttGlobal && typeof ttGlobal === 'object') return ttGlobal             ;
  const g = globalThis                        ;
  const candidate = g ? (g.tt ?? (g.GameGlobal ? g.GameGlobal.tt : undefined)) : undefined;
  if (!candidate || typeof candidate !== 'object') {
    throw new Error(
      'createTtPal：未检测到 tt 全局对象，请在抖音小游戏环境中运行（或注入 mock tt）',
    );
  }
  return candidate             ;
}

function readSystemInfo(tt           )            {
  try {
    if (typeof tt.getSystemInfoSync === 'function') {
      const info = tt.getSystemInfoSync();
      if (info && typeof info === 'object') return info             ;
    }
  } catch {
    // 取系统信息失败：全部走回退值
  }
  return {};
}

/**
 * 把 tt 的 safeArea 换算成 CSS 像素四边内边距。
 *
 * 抖音/微信的 safeArea 是「安全矩形」（含 left/top/right/bottom，常带 width/height），
 * 单位与 screenWidth 一致（逻辑像素）；个别基础库会给纯边距形式，两种都兼容。
 * 若安全矩形明显超出视口，视为按物理像素上报，再除以 dpr 折回。
 */
function readSafeArea(
  info           ,
  screenWidth        ,
  screenHeight        ,
  cssWidth        ,
  cssHeight        ,
  dpr        ,
)                                                               {
  const raw = info.safeArea;
  const zero = { top: 0, right: 0, bottom: 0, left: 0 };
  if (!raw || typeof raw !== 'object') return zero;

  // 带 width/height 的按「安全矩形」解释；否则按四边边距解释
  const asRect = typeof raw.width === 'number' || typeof raw.height === 'number';
  const unit = screenWidth > 0 ? cssWidth / screenWidth : 1;

  const build = (scale        )                                                               => {
    const top = nonNegative(raw.top) * scale;
    const left = nonNegative(raw.left) * scale;
    if (asRect) {
      // bottom / right 是坐标：取到视口边界的距离
      const bottomInset = Math.max(0, screenHeight - nonNegative(raw.bottom)) * scale;
      const rightInset = Math.max(0, screenWidth - nonNegative(raw.right)) * scale;
      return {
        top: clamp(top, cssHeight),
        right: clamp(rightInset, cssWidth),
        bottom: clamp(bottomInset, cssHeight),
        left: clamp(left, cssWidth),
      };
    }
    // 纯边距形式
    return {
      top: clamp(top, cssHeight),
      right: clamp(nonNegative(raw.right) * scale, cssWidth),
      bottom: clamp(nonNegative(raw.bottom) * scale, cssHeight),
      left: clamp(left, cssWidth),
    };
  };

  let area = build(unit);
  if (area.top + area.bottom >= cssHeight || area.left + area.right >= cssWidth) {
    const retry = build(unit / (dpr > 0 ? dpr : 1));
    if (retry.top + retry.bottom < cssHeight && retry.left + retry.right < cssWidth) {
      area = retry;
    } else {
      return zero;
    }
  }
  return area;
}

export function createTtPal(ttGlobal      )      {
  const tt = resolveTt(ttGlobal);

  const memory = new Map                ();
  /** 平台写入失败的 key：读取时以内存为准 */
  const memoryOnly = new Set        ();
  const timerIds = new Set        ();

  const call = (method        , ...args           )      => {
    try {
      const fn = tt[method];
      if (typeof fn !== 'function') return undefined;
      return fn.apply(tt, args);
    } catch {
      return undefined;
    }
  };

  const getScreen = ()             => {
    const info = readSystemInfo(tt);
    const screenWidth = positive(info.screenWidth, FALLBACK_WIDTH);
    const screenHeight = positive(info.screenHeight, FALLBACK_HEIGHT);
    const width = positive(info.windowWidth, screenWidth);
    const height = positive(info.windowHeight, screenHeight);
    const dpr = positive(info.pixelRatio, 1);
    const safe = readSafeArea(info, screenWidth, screenHeight, width, height, dpr);
    return {
      width,
      height,
      dpr,
      safeTop: safe.top,
      safeRight: safe.right,
      safeBottom: safe.bottom,
      safeLeft: safe.left,
      platform: 'tt',
    };
  };

  const storage                 = {
    get(key        )                {
      const k = String(key);
      if (!memoryOnly.has(k)) {
        const value = call('getStorageSync', k);
        if (typeof value === 'string' && value !== '') return value;
        // 抖音对不存在的 key 返回空字符串；非字符串值（历史/异常）不认
      }
      return memory.has(k) ? (memory.get(k)          ) : null;
    },
    set(key        , value        )       {
      const k = String(key);
      const text = typeof value === 'string' ? value : String(value);
      const api = tt.setStorageSync;
      if (typeof api === 'function') {
        try {
          api.call(tt, k, text);
          memory.delete(k);
          memoryOnly.delete(k);
          return;
        } catch {
          // 单 key 超限 / 存储不可用：降级内存，绝不上抛
        }
      }
      memory.set(k, text);
      memoryOnly.add(k);
    },
    remove(key        )       {
      const k = String(key);
      call('removeStorageSync', k);
      memory.delete(k);
      memoryOnly.delete(k);
    },
  };

  const bindInput = (handlers               )       => {
    if (!handlers || typeof handlers !== 'object') return;

    const emit = (
      fn                                       ,
      event           ,
      fallbackId = 0,
    )       => {
      if (typeof fn !== 'function') return;
      try {
        fn(pointOf(event, fallbackId));
      } catch {
        // 单个回调异常不阻断后续输入
      }
    };

    const register = (method        , fn                            )       => {
      try {
        if (typeof tt[method] === 'function') tt[method](fn);
      } catch {
        // 该触摸 API 不可用：其余手势继续可用
      }
    };

    register('onTouchStart', (event) => emit(handlers.down, event));
    register('onTouchMove', (event) => emit(handlers.move, event));
    register('onTouchEnd', (event) => emit(handlers.up, event));
    register('onTouchCancel', (event) => emit(handlers.cancel, event));
  };

  const vibrate = (kind                              )       => {
    if (typeof tt.vibrateShort !== 'function') return;
    const type = kind === 'medium' || kind === 'heavy' ? kind : 'light';
    try {
      const ret = tt.vibrateShort({
        type,
        success: () => {},
        fail: () => {},
      });
      if (ret && typeof ret.then === 'function') ret.then(undefined, () => {});
    } catch {
      // 不支持震动 / 关闭系统触感：静默 no-op
    }
  };

  const now = ()         => {
    try {
      const g = globalThis                        ;
      const perf = g ? g.performance : undefined;
      if (perf && typeof perf.now === 'function') {
        const t = perf.now();
        if (typeof t === 'number' && Number.isFinite(t)) return t;
      }
    } catch {
      // 降级 Date.now
    }
    return Date.now();
  };

  const raf = (cb                     )         => {
    if (typeof cb !== 'function') return 0;
    try {
      const g = globalThis                        ;
      if (g && typeof g.requestAnimationFrame === 'function') {
        return g.requestAnimationFrame(cb);
      }
    } catch {
      // 降级到定时器
    }
    const timer = setTimeout(() => {
      timerIds.delete(timer                     );
      try {
        cb(now());
      } catch {
        // 帧回调异常不重复抛出
      }
    }, 16)                     ;
    timerIds.add(timer);
    return timer;
  };

  const cancelRaf = (id        )       => {
    if (timerIds.has(id)) {
      timerIds.delete(id);
      clearTimeout(id                                            );
      return;
    }
    try {
      const g = globalThis                        ;
      if (g && typeof g.cancelAnimationFrame === 'function') g.cancelAnimationFrame(id);
    } catch {
      // 无取消能力时帧回调自身已吞错
    }
  };

  const onShow = (cb            )       => {
    if (typeof cb !== 'function') return;
    try {
      if (typeof tt.onShow === 'function') {
        tt.onShow(() => {
          try {
            cb();
          } catch {
            // 生命周期回调异常不外溢
          }
        });
      }
    } catch {
      // 无生命周期 API：调用方按无暂停处理
    }
  };

  const onHide = (cb            )       => {
    if (typeof cb !== 'function') return;
    try {
      if (typeof tt.onHide === 'function') {
        tt.onHide(() => {
          try {
            cb();
          } catch {
            // 生命周期回调异常不外溢
          }
        });
      }
    } catch {
      // 无生命周期 API：调用方按无暂停处理
    }
  };

  const share = (payload              )       => {
    if (typeof tt.shareAppMessage !== 'function') return;
    const options            = { title: payload && payload.title ? String(payload.title) : '' };
    if (payload && payload.desc) options.desc = String(payload.desc);
    if (payload && payload.imageUrl) options.imageUrl = String(payload.imageUrl);
    options.success = () => {};
    options.fail = () => {};
    try {
      const ret = tt.shareAppMessage(options);
      if (ret && typeof ret.then === 'function') ret.then(undefined, () => {});
    } catch {
      // 分享被拒 / 无分享环境：静默
    }
  };

  const launchQuery = ()                         => {
    const out                         = {};
    try {
      if (typeof tt.getLaunchOptionsSync !== 'function') return out;
      const options = tt.getLaunchOptionsSync();
      const query = options && typeof options === 'object' ? options.query : undefined;
      if (!query || typeof query !== 'object') return out;
      for (const key of Object.keys(query)) {
        const value = (query             )[key];
        if (value === null || value === undefined) continue;
        out[key] = String(value);
      }
    } catch {
      // 无启动参数能力：返回空表
    }
    return out;
  };

  /**
   * 离屏画布（卡面 / 背景缓存用）。首次 tt.createCanvas() 已被入口当作上屏画布，
   * 这里之后创建的才是离屏画布。任何失败都返回 undefined，不抛，调用方按缺失降级。
   * 返回类型在 Pal 契约里是 Surface：构造期已确认 API 存在，成功时才返回对象。
   */
  const createSurface = (width        , height        )                      => {
    if (typeof tt.createCanvas !== 'function') return undefined;
    try {
      const canvas = tt.createCanvas();
      if (!canvas || typeof canvas !== 'object') return undefined;
      canvas.width = surfaceSize(width);
      canvas.height = surfaceSize(height);
      if (typeof canvas.getContext !== 'function') return undefined;
      return canvas           ;
    } catch {
      // 离屏画布分配失败：不制造坏对象，交给 UI 直绘
      return undefined;
    }
  };

  const pal      = {
    platform: 'tt',
    getScreen,
    storage,
    bindInput,
    vibrate,
    now,
    raf,
    cancelRaf,
    onShow,
    onHide,
    share,
    launchQuery,
  };

  // 没有 tt.createCanvas 时省略该字段，而不是返回一个不能画的坏对象
  if (typeof tt.createCanvas === 'function') {
    pal.createSurface = (width        , height        ) =>
      createSurface(width, height)           ;
  }
  return pal;
}


//# sourceURL=/home/runner/work/Card-Dev/Card-Dev/src/platform/tt.ts