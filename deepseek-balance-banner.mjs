// DeepSeek 余额横幅(host profile 插件)
// 页面顶部偏右(白昼/夜间切换按钮左侧)显示 DeepSeek 账户余额,同时展示 USD 与 CNY。
// 依赖注入:webServer(注册路由 + 页面注入)、credentials(DEEPSEEK_API_KEY)。
// 余额接口:GET https://api.deepseek.com/user/balance(balance_infos 含多种币种)

const BALANCE_URL = 'https://api.deepseek.com/user/balance'
const BALANCE_TTL_MS = 25000
const REFRESH_MS = 60000

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
}

const PANEL_JS = `
(function () {
if (window.__dshBalanceBanner) return
window.__dshBalanceBanner = true

var css = [
  '.dsbb-root{position:fixed;top:12px;right:100px;z-index:2147482990;display:flex;align-items:center;gap:6px;' +
    'font-family:inherit;user-select:none;pointer-events:auto}',
  '.dsbb-chip{display:inline-flex;align-items:center;gap:4px;padding:4px 9px;border-radius:999px;' +
    'background:var(--dsw-alias-bg-overlay);border:1px solid var(--dsw-alias-border-l2);' +
    'color:var(--dsw-alias-label-primary);font-size:12px;font-weight:600;cursor:pointer;' +
    'box-shadow:0 1px 6px rgba(0,0,0,.25);transition:filter .15s ease}',
  '.dsbb-chip:hover{filter:brightness(1.15)}',
  '.dsbb-chip.neg{color:var(--dsw-alias-state-warn-primary)}',
  '.dsbb-chip .cur{font-weight:400;opacity:.75;font-size:11px}',
  '.dsbb-coin{font-size:11px;opacity:.9}',
  '.dsbb-note{position:absolute;top:calc(100% + 6px);right:6px;white-space:nowrap;font-size:11px;' +
    'color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-overlay);' +
    'border:1px solid var(--dsw-alias-border-l1);border-radius:6px;padding:2px 8px;opacity:0;' +
    'transition:opacity .15s ease;pointer-events:none}',
  '.dsbb-root:hover .dsbb-note{opacity:1}',
  '.dsbb-pulse{position:fixed;z-index:2147482991;pointer-events:none;font-family:inherit;' +
    'font-weight:800;color:#ff3b30;font-size:16px;white-space:nowrap;' +
    'text-shadow:0 0 10px rgba(255,59,48,.85),0 1px 2px rgba(0,0,0,.6);' +
    'animation:dsbb-pulse-anim .95s ease-in forwards}',
  '.dsbb-pulse.big{font-size:21px;color:#ff1f1f;' +
    'text-shadow:0 0 14px rgba(255,31,31,.95),0 1px 3px rgba(0,0,0,.7)}',
  '@keyframes dsbb-pulse-anim{0%{opacity:0;transform:translateY(8px) scale(.7)}' +
    '12%{opacity:1;transform:translateY(0) scale(1.15)}' +
    '55%{opacity:.92;transform:translateY(-9px) scale(1)}' +
    '100%{opacity:0;transform:translateY(-28px) scale(.94)}}',
  '.dsbb-gain{position:fixed;z-index:2147482991;pointer-events:none;font-family:inherit;' +
    'font-weight:800;color:#2ecc71;font-size:16px;white-space:nowrap;' +
    'text-shadow:0 0 10px rgba(46,204,113,.85),0 1px 2px rgba(0,0,0,.4);' +
    'animation:dsbb-gain-anim 1.1s ease-out forwards}',
  '.dsbb-gain.big{font-size:21px;color:#34e07d;' +
    'text-shadow:0 0 14px rgba(52,224,125,.95),0 1px 3px rgba(0,0,0,.5)}',
  '@keyframes dsbb-gain-anim{0%{opacity:0;transform:translateY(14px) scale(.7)}' +
    '14%{opacity:1;transform:translateY(0) scale(1.18)}' +
    '60%{opacity:.95;transform:translateY(-12px) scale(1.02)}' +
    '100%{opacity:0;transform:translateY(-34px) scale(.96)}}',
  '.dsbb-totals{position:absolute;top:calc(100% + 6px);right:0;font-size:10.5px;' +
    'color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-overlay);' +
    'border:1px solid var(--dsw-alias-border-l1);border-radius:5px;padding:1px 7px;' +
    'white-space:nowrap;opacity:0;transition:opacity .15s ease;pointer-events:none}',
  '.dsbb-root:hover .dsbb-totals{opacity:1}',
  '.dsbb-peak{display:inline-flex;align-items:center;gap:4px;padding:4px 9px;border-radius:999px;' +
    'font-size:11px;font-weight:600;cursor:default;border:1px solid;user-select:none}', '.dsbb-peak.high{color:#ff8a3d;border-color:rgba(255,138,61,.45);background:rgba(255,110,30,.08)}',
  '.dsbb-peak.low{color:#3fd27a;border-color:rgba(63,210,122,.45);background:rgba(46,204,113,.08)}',
  '.dsbb-peak .sub{font-weight:400;opacity:.75;font-size:10px}',
  '.dsbb-demo-shape{position:fixed;z-index:2147482992;pointer-events:none;font-family:inherit;font-weight:800;' +
    'font-size:30px;letter-spacing:.02em;opacity:.9}',
  '.dsbb-demo-cost{left:38%;top:200px;color:#ff3b30;text-shadow:0 0 18px rgba(255,59,48,.8)}',
  '.dsbb-demo-gain{left:52%;top:260px;color:#2ecc71;text-shadow:0 0 18px rgba(46,204,113,.8)}'
].join('\\n')
var styleEl = document.createElement('style')
styleEl.textContent = css
document.head.appendChild(styleEl)

var root = document.createElement('div')
root.className = 'dsbb-root'
var note = document.createElement('div')
note.className = 'dsbb-note'
note.textContent = '点击刷新 · 每 60 秒自动刷新'
root.appendChild(note)
var totalsEl = document.createElement('div')
totalsEl.className = 'dsbb-totals'
root.appendChild(totalsEl)
document.body.appendChild(root)

var chips = {}
var lastBalances = {}
var sessionCost = {}
var sessionGain = {}

/* ===== 峰谷时段识别(DeepSeek 官方计费规则) =====
 * 高峰:北京时间 周一至周五 9:00-12:00、14:00-18:00(价格 2 倍)
 * 低谷:其余时间(半价);周六/周日 全天低谷价(2026-08-23 00:00 起官方规则)
 */
var peakTag = null

function beijingNow() {
  var now = new Date()
  var utcMs = now.getTime() + now.getTimezoneOffset() * 60000
  return new Date(utcMs + 8 * 3600000)
}

function isPeakPeriod(bj) {
  var day = bj.getDay()
  if (day === 0 || day === 6) return { peak: false, weekend: true }
  var h = bj.getHours()
  var inMorning = h >= 9 && h < 12
  var inAfternoon = h >= 14 && h < 18
  return { peak: inMorning || inAfternoon, weekend: false }
}

function ensurePeakTag() {
  if (peakTag) return peakTag
  peakTag = el('span', 'dsbb-peak')
  root.appendChild(peakTag)
  return peakTag
}

function updatePeakTag() {
  var bj = beijingNow()
  var info = isPeakPeriod(bj)
  var tag = ensurePeakTag()
  var h = String(bj.getHours()).padStart(2, '0')
  var m = String(bj.getMinutes()).padStart(2, '0')
  if (info.weekend) {
    tag.className = 'dsbb-peak low'
    tag.textContent = ''
    tag.appendChild(el('span', null, '🟢 周末·全天低谷价'))
    tag.appendChild(el('span', 'sub', ' 北京 ' + h + ':' + m))
    tag.title = '周六/周日全天不区分峰谷,统一按低谷时段价格计费'
  } else if (info.peak) {
    tag.className = 'dsbb-peak high'
    tag.textContent = ''
    tag.appendChild(el('span', null, '🔴 高峰时段·标准价'))
    tag.appendChild(el('span', 'sub', ' 北京 ' + h + ':' + m))
    tag.title = '高峰时段:北京时间 9:00-12:00、14:00-18:00(价格为低谷 2 倍)'
  } else {
    tag.className = 'dsbb-peak low'
    tag.textContent = ''
    tag.appendChild(el('span', null, '🟢 低谷时段·半价'))
    tag.appendChild(el('span', 'sub', ' 北京 ' + h + ':' + m))
    tag.title = '低谷时段:北京时间 12:00-14:00、18:00-次日9:00(半价);周末全天为低谷价'
  }
}

function el(tag, cls, text) {
  var node = document.createElement(tag)
  if (cls) node.className = cls
  if (text !== undefined) node.textContent = text
  return node
}

function fmt(v, currency) {
  var num = Number(v)
  var fixed = isFinite(num) ? num.toFixed(2) : '--'
  return currency === 'CNY' ? '¥' + fixed : '$' + fixed
}

function ensureChip(currency) {
  if (chips[currency]) return chips[currency]
  var chip = el('button', 'dsbb-chip')
  chip.type = 'button'
  var coin = el('span', 'dsbb-coin', currency === 'CNY' ? '¥' : '$')
  var val = el('span', 'dsbb-val', '…')
  var cur = el('span', 'cur', currency === 'CNY' ? '人民币' : 'USD')
  chip.appendChild(coin)
  chip.appendChild(val)
  chip.appendChild(cur)
  chip.addEventListener('click', function () { refresh() })
  root.appendChild(chip)
  chips[currency] = { chip: chip, val: val }
  chip.style.display = 'inline-flex'
  return chips[currency]
}

function render(balances) {
  balances.forEach(function (b) {
    var slot = ensureChip(b.currency)
    slot.val.textContent = fmt(b.totalBalance, b.currency)
    var num = Number(b.totalBalance)
    slot.chip.classList.toggle('neg', isFinite(num) && num < 0)
  })
}

/** 从对应余额胶囊旁弹出飘字动画。dir=true 为扣款(红),false 为充值(绿)。 */
function popFloat(currency, amount, isCost) {
  var slot = chips[currency]
  var chip = slot ? slot.chip : root
  var rect = chip.getBoundingClientRect()
  var text = isCost
    ? (currency === 'CNY' ? '-¥' : '-$') + amount.toFixed(2)
    : (currency === 'CNY' ? '+¥' : '+$') + amount.toFixed(2)
  var float = document.createElement('div')
  float.className = isCost ? 'dsbb-pulse' : 'dsbb-gain'
  if (amount > 0.02) float.className += ' big'
  float.textContent = text
  float.style.left = (rect.left + rect.width / 2 - 42) + 'px'
  float.style.top = (rect.top - 2) + 'px'
  document.body.appendChild(float)
  setTimeout(function () {
    if (float.parentNode) float.parentNode.removeChild(float)
  }, 1200)
}

function updateTotals() {
  var parts = []
  if (sessionCost.CNY || sessionCost.USD) {
    var c = (sessionCost.CNY || 0)
    var u = (sessionCost.USD || 0)
    parts.push('扣款 ' + (c > 0 ? '-¥' + c.toFixed(2) : '') + (u > 0 ? ' -$' + u.toFixed(2) : ''))
  }
  if (sessionGain.CNY || sessionGain.USD) {
    var gc = (sessionGain.CNY || 0)
    var gu = (sessionGain.USD || 0)
    parts.push('充值 ' + (gc > 0 ? '+¥' + gc.toFixed(2) : '') + (gu > 0 ? ' +$' + gu.toFixed(2) : ''))
  }
  totalsEl.textContent = parts.length > 0
    ? '本次会话 ' + parts.join(' · ')
    : '本次会话 暂无扣款/充值记录'
}

/** 对比上一次余额:减少→扣血动画;增加→充值动画。 */
function diffAndPulse(balances) {
  balances.forEach(function (b) {
    var prev = lastBalances[b.currency]
    if (prev !== undefined) {
      var delta = Number(prev) - Number(b.totalBalance)
      if (delta > 0.0005) {
        sessionCost[b.currency] = (sessionCost[b.currency] || 0) + delta
        popFloat(b.currency, delta, true)
        updateTotals()
      } else if (delta < -0.0005) {
        var gain = -delta
        sessionGain[b.currency] = (sessionGain[b.currency] || 0) + gain
        popFloat(b.currency, gain, false)
        updateTotals()
      }
    }
    lastBalances[b.currency] = Number(b.totalBalance)
  })
}

var busy = false
function refresh() {
  if (busy) return
  busy = true
  fetch('/dsb-balance.json', { cache: 'no-store' })
    .then(function (r) { return r.json() })
    .then(function (d) {
      if (d && d.ok && Array.isArray(d.balances)) {
        diffAndPulse(d.balances)
        render(d.balances)
      }
    })
    .catch(function () {})
    .finally(function () { busy = false })
}

refresh()
setInterval(refresh, 60000)

updatePeakTag()
setInterval(updatePeakTag, 60000)

/** 动态避让:把横幅放到顶部右半区按钮群(主题切换/Session log 等)的左侧,永不重叠。 */
function relocate() {
  try {
    var winW = window.innerWidth || document.documentElement.clientWidth || 1280
    var leftBound = Infinity
    var nodes = document.querySelectorAll('button, [role="button"], a, [role="tab"]')
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i]
      if (node.closest && node.closest('.dsbb-root')) continue
      var r = node.getBoundingClientRect()
      if (r.width <= 0 || r.height <= 0) continue
      // 只认顶部右 28% 区域内的按钮(主题切换 / Session log 等),排除横跨全宽的提示条
      if (r.top < 48 && r.left > winW * 0.72 && r.left < winW - 8 && r.left < leftBound) {
        leftBound = r.left
      }
    }
    var w = root.offsetWidth || 0
    if (isFinite(leftBound) && leftBound < winW) {
      root.style.right = 'auto'
      root.style.left = Math.max(4, leftBound - w - 12) + 'px'
    } else {
      root.style.left = 'auto'
      root.style.right = '100px'
    }
  } catch (e) {}
}
relocate()
setInterval(relocate, 1500)

// 调试/演示:URL 带 ?dsb-demo=1 时循环播放扣款/充值动画,并放置常驻预览大字
try {
  if (new URLSearchParams(location.search).get('dsb-demo') === '1') {
    var demoA = document.createElement('div')
    demoA.className = 'dsbb-demo-shape dsbb-demo-cost'
    demoA.textContent = '-0.01¥'
    var demoB = document.createElement('div')
    demoB.className = 'dsbb-demo-shape dsbb-demo-gain'
    demoB.textContent = '+0.05¥'
    document.body.appendChild(demoA)
    document.body.appendChild(demoB)
    var demoCount = 0
    setInterval(function () {
      demoCount += 1
      var isCost = demoCount % 2 === 1
      var amount = 0.01 + Math.random() * 0.06
      popFloat('CNY', amount, isCost)
    }, 800)
  }
} catch (e) {}
})()
`

export default {
  name: 'deepseek-balance-banner',
  inject: ['webServer', 'credentials'],
  apply(ctx) {
    let balanceCache = null
    let balanceInFlight = null

    async function apiKey() {
      const hit = await ctx.credentials.resolve('DEEPSEEK_API_KEY')
      if (hit !== undefined) return hit.value
      throw new Error('未配置 DEEPSEEK_API_KEY')
    }

    async function fetchBalance() {
      const key = await apiKey()
      const res = await fetch(BALANCE_URL, {
        headers: { Authorization: 'Bearer ' + key },
        signal: AbortSignal.timeout(20000),
      })
      if (!res.ok) {
        return { ok: false, code: 'HTTP', error: 'HTTP ' + res.status + ': ' + (await res.text()).slice(0, 200) }
      }
      const data = await res.json()
      if (!data || !Array.isArray(data.balance_infos)) {
        return { ok: false, code: 'SHAPE', error: '余额接口结构异常' }
      }
      return { ok: true, data: data }
    }

    function getBalance() {
      const now = Date.now()
      if (balanceCache && now - balanceCache.at < BALANCE_TTL_MS) {
        return Promise.resolve(balanceCache.payload)
      }
      if (balanceInFlight) return balanceInFlight
      balanceInFlight = fetchBalance()
        .then((r) => {
          if (r.ok) {
            balanceCache = { at: now, payload: r }
            return r
          }
          return r
        })
        .catch((e) => ({ ok: false, error: '余额服务异常: ' + String((e && e.message) || e) }))
        .finally(() => { balanceInFlight = null })
      return balanceInFlight
    }

    const disposers = []

    disposers.push(ctx.webServer.register({
      kind: 'exact',
      path: '/dsb-balance.json',
      handler: async (req, res) => {
        try {
          const r = await getBalance()
          if (!r.ok) {
            res.writeHead(200, JSON_HEADERS)
            res.end(JSON.stringify({ ok: false, error: r.error }))
            return
          }
          const balances = r.data.balance_infos.map((info) => ({
            currency: String(info.currency || ''),
            totalBalance: Number(info.total_balance),
            grantedBalance: Number(info.granted_balance),
            toppedUpBalance: Number(info.topped_up_balance),
          }))
          res.writeHead(200, JSON_HEADERS)
          res.end(JSON.stringify({
            ok: true,
            isAvailable: !!r.data.is_available,
            balances,
            updatedAt: new Date().toISOString(),
          }))
        } catch (e) {
          res.writeHead(200, JSON_HEADERS)
          res.end(JSON.stringify({ ok: false, error: '余额请求失败: ' + String((e && e.message) || e) }))
        }
      },
    }))

    disposers.push(ctx.webServer.register({
      kind: 'exact',
      path: '/dsb-balance/panel.js',
      handler: (req, res) => {
        res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store' })
        res.end(PANEL_JS)
      },
    }))

    disposers.push(ctx.webServer.tapIndex((html) => {
      if (html.indexOf('/dsb-balance/panel.js') !== -1) return html
      const tag = '<script defer src="/dsb-balance/panel.js"></script>'
      if (html.indexOf('</body>') !== -1) return html.replace('</body>', tag + '</body>')
      return html + tag
    }))

    ctx.effect(() => () => {
      for (const d of disposers) {
        try { d() } catch (e) {}
      }
    })
  },
}
