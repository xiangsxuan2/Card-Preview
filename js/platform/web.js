/**
 * Web 宿主 Pal 实现。
 *
 * 约束：模块顶层不触碰 window / document；所有宿主访问都发生在函数内部，
 * 便于 Node 单测注入 mock window（见 tests/pal.test.ts）。
 * 任何宿主 API 缺失都降级为 no-op，不得抛错导致白屏。
 */
             
                
             
      
             
               
                 
          
                  

                                     

const FALLBACK_WIDTH = 375;
const FALLBACK_HEIGHT = 667;

/** 取有限数字，否则回退 */
function num(value         , fallback        )         {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** 取有限正数，否则回退 */
function positive(value         , fallback        )         {
  const n = num(value, fallback);
  return n > 0 ? n : fallback;
}

/** 离屏画布边长：取整、至少 1 像素，避免 0 尺寸画布 */
function surfaceSize(value         )         {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : 0;
  return n > 0 ? n : 1;
}

/** 安全区/边距：负数与 NaN 一律归零 */
function inset(raw         )         {
  const n = typeof raw === 'number' ? raw : parseFloat(String(raw ?? ''));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function firstTouch(list         )                   {
  if (!list || typeof list !== 'object') return null;
  const arr = list                      ;
  if (typeof arr.length !== 'number' || arr.length < 1) return null;
  const item = arr[0];
  return item && typeof item === 'object' ? (item             ) : null;
}

/** 事件 -> 视口 CSS 坐标（PointerEvent 优先，回退 page / 兼容字段） */
function pointOf(event           , fallbackId        )             {
  const source = event && typeof event === 'object' ? event : {};
  const x = num(source.clientX, num(source.pageX, num(source.x, 0)));
  const y = num(source.clientY, num(source.pageY, num(source.y, 0)));
  const id = typeof source.pointerId === 'number' ? source.pointerId : fallbackId;
  return { x, y, id };
}

/** 触摸事件 -> 伪 PointerEvent，供老浏览器无 Pointer Events 时复用同一套映射 */
function touchAsPointer(event           )            {
  const touch = firstTouch(event?.changedTouches) ?? firstTouch(event?.touches);
  if (!touch) return event ?? {};
  return {
    clientX: num(touch.clientX, num(touch.pageX, 0)),
    clientY: num(touch.clientY, num(touch.pageY, 0)),
    pointerId: typeof touch.identifier === 'number' ? touch.identifier : 0,
  };
}

function preventDefault(event           )       {
  try {
    if (event && typeof event.preventDefault === 'function') event.preventDefault();
  } catch {
    // 被动监听器下 preventDefault 会抛，忽略即可
  }
}

function globalWindow()                {
  const g = globalThis                        ;
  const candidate = g ? g.window : undefined;
  return candidate && typeof candidate === 'object' ? (candidate          ) : null;
}

export function createWebPal(win         )      {
  const host = win ?? globalWindow();
  if (!host) {
    throw new Error('createWebPal：未检测到 window，请在浏览器环境运行或注入 mock window');
  }

  const w = host                        ;

  const memory = new Map                ();
  /** 平台写入失败的 key：读取时以内存为准，避免读到平台侧旧值 */
  const memoryOnly = new Set        ();
  const timerIds = new Set        ();
  const showCallbacks                    = [];
  const hideCallbacks                    = [];
  let visibilityBound = false;
  let safeCache                                                                                   = null;

  const docOf = ()                   => {
    const d = w.document;
    return d && typeof d === 'object' ? (d             ) : null;
  };

  const storageOf = ()                   => {
    try {
      const s = w.localStorage;
      if (!s || typeof s !== 'object') return null;
      if (
        typeof s.getItem !== 'function' ||
        typeof s.setItem !== 'function' ||
        typeof s.removeItem !== 'function'
      ) {
        return null;
      }
      return s             ;
    } catch {
      // 隐私模式 / 禁用 Cookie 时访问 localStorage 本身就会抛
      return null;
    }
  };

  const on = (target           , type        , fn                            )       => {
    try {
      if (typeof target.addEventListener === 'function') {
        target.addEventListener(type, fn, { passive: false });
        return;
      }
    } catch {
      // 某些宿主不接受 options，退回两参数形式
    }
    try {
      if (typeof target.addEventListener === 'function') target.addEventListener(type, fn);
    } catch {
      // 监听失败：输入不可用但不白屏
    }
  };

  const storage                 = {
    get(key        )                {
      const k = String(key);
      if (!memoryOnly.has(k)) {
        try {
          const s = storageOf();
          if (s) {
            const value = s.getItem(k);
            if (typeof value === 'string') return value;
          }
        } catch {
          // 读异常走内存兜底
        }
      }
      return memory.has(k) ? (memory.get(k)          ) : null;
    },
    set(key        , value        )       {
      const k = String(key);
      const text = typeof value === 'string' ? value : String(value);
      try {
        const s = storageOf();
        if (s) {
          s.setItem(k, text);
          memory.delete(k);
          memoryOnly.delete(k);
          return;
        }
      } catch {
        // 配额 / 隐私模式写入失败：降级到内存
      }
      memory.set(k, text);
      memoryOnly.add(k);
    },
    remove(key        )       {
      const k = String(key);
      try {
        const s = storageOf();
        if (s) s.removeItem(k);
      } catch {
        // 删除失败不影响内存清理
      }
      memory.delete(k);
      memoryOnly.delete(k);
    },
  };

  /**
   * 用 CSS env(safe-area-inset-*) 探针读取安全区，单位 CSS 像素。
   * 结果按视口尺寸缓存；旋转/尺寸变化后重测。
   */
  const readSafeArea = (
    width        ,
    height        ,
    dpr        ,
  )                                                                            => {
    const key = `${Math.round(width)}x${Math.round(height)}x${dpr}`;
    if (safeCache && safeCache.key === key) return safeCache;

    const zero = { key, top: 0, right: 0, bottom: 0, left: 0 };
    const d = docOf();
    const body = d && d.body ? (d.body             ) : null;
    if (!d || !body || typeof d.createElement !== 'function' || typeof w.getComputedStyle !== 'function') {
      // 探针暂不可用（body 未就绪）不缓存，等宿主就绪后重试
      return zero;
    }

    let el                   = null;
    let result = zero;
    let measured = false;
    try {
      el = d.createElement('div')             ;
      if (el && el.style && typeof el.style === 'object') {
        el.style.cssText =
          'position:fixed;left:-1px;top:-1px;width:0;height:0;visibility:hidden;pointer-events:none;' +
          'padding-top:env(safe-area-inset-top,0px);' +
          'padding-right:env(safe-area-inset-right,0px);' +
          'padding-bottom:env(safe-area-inset-bottom,0px);' +
          'padding-left:env(safe-area-inset-left,0px);';
      }
      if (typeof body.appendChild === 'function') body.appendChild(el);
      const style = w.getComputedStyle(el, null);
      result = {
        key,
        top: inset(style && style.paddingTop),
        right: inset(style && style.paddingRight),
        bottom: inset(style && style.paddingBottom),
        left: inset(style && style.paddingLeft),
      };
      measured = true;
    } catch {
      result = zero;
    } finally {
      try {
        if (el) {
          if (typeof el.remove === 'function') el.remove();
          else if (typeof body.removeChild === 'function') body.removeChild(el);
        }
      } catch {
        // 探针清理失败无影响
      }
    }
    if (measured) safeCache = result;
    return result;
  };

  const getScreen = ()             => {
    const d = docOf();
    const root = d && d.documentElement ? (d.documentElement             ) : null;
    const width = positive(w.innerWidth, positive(root?.clientWidth, FALLBACK_WIDTH));
    const height = positive(w.innerHeight, positive(root?.clientHeight, FALLBACK_HEIGHT));
    const dpr = positive(w.devicePixelRatio, 1);
    const safe = readSafeArea(width, height, dpr);
    return {
      width,
      height,
      dpr,
      safeTop: safe.top,
      safeRight: safe.right,
      safeBottom: safe.bottom,
      safeLeft: safe.left,
      platform: 'web',
    };
  };

  const bindInput = (handlers               )       => {
    if (!handlers || typeof handlers !== 'object') return;
    /** 记录按下中的 pointerId：只有仍在按下的指针丢失捕获才算 cancel */
    const activePointers = new Set        ();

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

    on(w, 'pointerdown', (event) => {
      preventDefault(event);
      activePointers.add(pointOf(event, 0).id);
      emit(handlers.down, event);
    });
    on(w, 'pointermove', (event) => emit(handlers.move, event));
    on(w, 'pointerup', (event) => {
      activePointers.delete(pointOf(event, 0).id);
      emit(handlers.up, event);
    });
    on(w, 'pointercancel', (event) => {
      activePointers.delete(pointOf(event, 0).id);
      emit(handlers.cancel, event);
    });
    // 指针捕获丢失（手指滑出画布、系统手势介入）等价于 cancel
    on(w, 'lostpointercapture', (event) => {
      const id = pointOf(event, 0).id;
      if (!activePointers.has(id)) return;
      activePointers.delete(id);
      emit(handlers.cancel, event);
    });

    const hasPointer =
      typeof w.PointerEvent === 'function' || typeof w.onpointerdown !== 'undefined';
    if (!hasPointer) {
      on(w, 'touchstart', (event) => {
        preventDefault(event);
        emit(handlers.down, touchAsPointer(event));
      });
      on(w, 'touchmove', (event) => {
        preventDefault(event);
        emit(handlers.move, touchAsPointer(event));
      });
      on(w, 'touchend', (event) => {
        preventDefault(event);
        emit(handlers.up, touchAsPointer(event));
      });
      on(w, 'touchcancel', (event) => emit(handlers.cancel, touchAsPointer(event)));
    }
  };

  const vibrate = (kind                              )       => {
    const pattern = kind === 'heavy' ? [30] : kind === 'medium' ? [18] : [10];
    try {
      const nav = w.navigator                         ;
      if (!nav || typeof nav.vibrate !== 'function') return;
      const ret = nav.vibrate(pattern);
      // 部分浏览器返回 Promise，失败时静默
      if (ret && typeof ret.then === 'function') ret.then(undefined, () => {});
      if (ret && typeof ret.catch === 'function') ret.catch(() => {});
    } catch {
      // 不支持震动的宿主直接 no-op
    }
  };

  const now = ()         => {
    try {
      const perf = w.performance                         ;
      if (perf && typeof perf.now === 'function') {
        const t = perf.now();
        if (typeof t === 'number' && Number.isFinite(t)) return t;
      }
    } catch {
      // 降级到 Date.now
    }
    return Date.now();
  };

  const raf = (cb                     )         => {
    if (typeof cb !== 'function') return 0;
    try {
      if (typeof w.requestAnimationFrame === 'function') {
        const id = w.requestAnimationFrame(cb);
        if (typeof id === 'number') return id;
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
      if (typeof w.cancelAnimationFrame === 'function') w.cancelAnimationFrame(id);
    } catch {
      // 无 cancelAnimationFrame 时无计可施，帧回调自身已吞错
    }
  };

  const runCallbacks = (list                   )       => {
    for (const cb of list.slice()) {
      try {
        cb();
      } catch {
        // 生命周期回调异常不外溢
      }
    }
  };

  const dispatchVisibility = ()       => {
    const d = docOf();
    const hidden = d ? d.hidden === true || d.visibilityState === 'hidden' : false;
    runCallbacks(hidden ? hideCallbacks : showCallbacks);
  };

  const bindVisibility = ()       => {
    if (visibilityBound) return;
    const d = docOf();
    if (!d) return;
    visibilityBound = true;
    on(d, 'visibilitychange', () => dispatchVisibility());
  };

  const share = (payload              )       => {
    try {
      const nav = w.navigator                         ;
      if (!nav || typeof nav.share !== 'function') return;
      const data            = { title: payload && payload.title ? String(payload.title) : '' };
      if (payload && payload.desc) data.text = String(payload.desc);
      const ret = nav.share(data);
      if (ret && typeof ret.then === 'function') ret.then(undefined, () => {});
    } catch {
      // 用户取消 / 非安全上下文：静默
    }
  };

  const launchQuery = ()                         => {
    const out                         = {};
    try {
      const loc = w.location                         ;
      const search = loc && typeof loc.search === 'string' ? loc.search : '';
      if (!search) return out;
      const params = new URLSearchParams(search);
      params.forEach((value, key) => {
        out[key] = value;
      });
    } catch {
      // 无 location 或参数非法时返回空表
    }
    return out;
  };

  const hasSurfaceFactory = ()          => {
    const d = docOf();
    return Boolean(d && typeof d.createElement === 'function');
  };

  /**
   * 离屏画布（卡面 / 背景缓存用）。创建失败返回 undefined，调用方按「无缓存」降级。
   * 返回类型在 Pal 契约里是 Surface：构造期已确认宿主有 document，成功时才返回对象。
   */
  const createSurface = (width        , height        )                      => {
    try {
      const d = docOf();
      if (!d || typeof d.createElement !== 'function') return undefined;
      const canvas = d.createElement('canvas')             ;
      if (!canvas || typeof canvas !== 'object') return undefined;
      canvas.width = surfaceSize(width);
      canvas.height = surfaceSize(height);
      if (typeof canvas.getContext !== 'function') return undefined;
      return canvas           ;
    } catch {
      // 内存不足 / 宿主限制：不制造坏对象，交给 UI 直绘
      return undefined;
    }
  };

  const pal      = {
    platform: 'web',
    getScreen,
    storage,
    bindInput,
    vibrate,
    now,
    raf,
    cancelRaf,
    onShow: (cb            )       => {
      if (typeof cb !== 'function') return;
      showCallbacks.push(cb);
      bindVisibility();
    },
    onHide: (cb            )       => {
      if (typeof cb !== 'function') return;
      hideCallbacks.push(cb);
      bindVisibility();
    },
    share,
    launchQuery,
  };

  // 没有 document 时省略该字段，而不是返回一个不能画的坏对象
  if (hasSurfaceFactory()) {
    pal.createSurface = (width        , height        ) =>
      createSurface(width, height)           ;
  }
  return pal;
}


//# sourceURL=/home/runner/work/Card-Dev/Card-Dev/src/platform/web.ts