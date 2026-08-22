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
  '.dsbb-root{position:fixed;top:8px;right:100px;z-index:2147482990;display:flex;align-items:center;gap:6px;' +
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
  '.dsbb-root:hover .dsbb-note{opacity:1}'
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
document.body.appendChild(root)

var chips = {}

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

var busy = false
function refresh() {
  if (busy) return
  busy = true
  fetch('/dsb-balance.json', { cache: 'no-store' })
    .then(function (r) { return r.json() })
    .then(function (d) {
      if (d && d.ok && Array.isArray(d.balances)) render(d.balances)
    })
    .catch(function () {})
    .finally(function () { busy = false })
}

refresh()
setInterval(refresh, 60000)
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
