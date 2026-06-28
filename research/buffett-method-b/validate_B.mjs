// End-to-end validation of fetchBuffettAdj logic against live FRED+Yahoo.
const METHOD_B = { a: 12.9636, b: 1.9729, c: 10.6643, gapMean: 0, gapStd: 29.9985 }

async function fredSeries(id, cosd) {
  const url = `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}${cosd ? `&cosd=${cosd}` : ''}`
  const t = await (await fetch(url)).text()
  const out = []
  for (const line of t.trim().split('\n').slice(1)) {
    const c = line.split(','); const v = parseFloat(c[1])
    if (Number.isFinite(v)) out.push({ date: c[0], value: v })
  }
  return out
}
const lastV = (s) => s[s.length - 1]
function yearsAgo(n){const d=new Date();d.setFullYear(d.getFullYear()-n);return d.toISOString().slice(0,10)}
function monthsAgo(n){const d=new Date();d.setMonth(d.getMonth()-n);return d.toISOString().slice(0,10)}

async function yahooLast(sym){
  const url=`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=5d&interval=1d`
  const j=await (await fetch(url,{headers:{'User-Agent':'Mozilla/5.0'}})).json()
  const q=j.chart.result[0].indicators.quote[0].close.filter(x=>x!=null)
  return q[q.length-1]
}
function trailingAvgCpiYoY(cpi){
  const yoy=[]
  for(let i=12;i<cpi.length;i++){const p=cpi[i-12];if(p&&p.value)yoy.push((cpi[i].value/p.value-1)*100)}
  const last=yoy.slice(-120)
  return last.reduce((s,v)=>s+v,0)/last.length
}

const [wil,gdp,cp,gs10,cpi]=await Promise.all([
  yahooLast('^FTW5000'),
  fredSeries('GDP',monthsAgo(9)),
  fredSeries('CP',monthsAgo(9)),
  fredSeries('GS10',monthsAgo(3)),
  fredSeries('CPIAUCSL',yearsAgo(13)),
])
const G=lastV(gdp),C=lastV(cp),Y=lastV(gs10)
const expInfl=trailingAvgCpiYoY(cpi)
const buffett=wil/G.value*100
const profitShare=C.value/G.value*100
const real10y=Y.value-expInfl
const fair=METHOD_B.a+METHOD_B.b*real10y+METHOD_B.c*profitShare
const gap=buffett-fair
const z=(gap-METHOD_B.gapMean)/METHOD_B.gapStd
const status=z>=1.5?'🔴 거품권':z>=0.75?'🟡 고평가':'🟢 적정'
console.log({wil, gdp:G, cp:C, gs10:Y, expInfl:+expInfl.toFixed(2)})
console.log({buffett:+buffett.toFixed(1), profitShare:+profitShare.toFixed(2), real10y:+real10y.toFixed(2),
             fair:+fair.toFixed(1), gap:+gap.toFixed(1), z:+z.toFixed(2), status})
